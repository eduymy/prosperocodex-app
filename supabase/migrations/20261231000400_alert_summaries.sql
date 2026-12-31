-- SPEC035 / T1 — what each alert is: one sentence per project, app or video (RF1, RF6, RNF2, RNF3).
-- Additive and backward compatible: a new table and function, two nullable columns on alerts and
-- three columns at the end of active_alerts. The deployed web and workers keep working.
-- Errors: 42501 not admin; 23514 the text is longer than 140 characters (or an invalid kind).

-- 1. The sentences (RF1) -------------------------------------------------------------------------
-- subject_key: repo = lower(full_name); app = '<catalog source id>:<app_key>'; video = YouTube id.
-- ai_text, source_hash and processed_at are written only by the index job; manual_text only by
-- the panel, and it always wins (D7).
create table if not exists public.alert_summaries (
  kind         text not null check (kind in ('repo', 'app', 'video')),
  subject_key  text not null check (subject_key ~ '\S'),
  ai_text      text check (ai_text ~ '\S' and length(ai_text) <= 140),
  manual_text  text check (manual_text ~ '\S' and length(manual_text) <= 140),
  source_hash  text,                  -- of the source text already processed (null: request failed)
  processed_at timestamptz,           -- last time the job asked about this subject
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (kind, subject_key)
);

drop trigger if exists alert_summaries_set_updated_at on public.alert_summaries;
create trigger alert_summaries_set_updated_at before update on public.alert_summaries
  for each row execute function public.set_updated_at();

-- 2. The subject of each alert (written by alerts-build; radar alerts have none, RF7) -------------
alter table public.alerts
  add column if not exists subject_kind text,
  add column if not exists subject_key  text;

alter table public.alerts drop constraint if exists alerts_subject_check;
alter table public.alerts add constraint alerts_subject_check
  check ((subject_kind is null) = (subject_key is null)
         and (subject_kind is null or subject_kind in ('repo', 'app', 'video')));

-- 3. Access (RNF3) -------------------------------------------------------------------------------
alter table public.alert_summaries enable row level security;
revoke all on public.alert_summaries from anon, authenticated;

-- anon: only what active_alerts needs.
grant select (kind, subject_key, ai_text, manual_text) on public.alert_summaries to anon;
grant select on public.alert_summaries to authenticated;
grant insert (kind, subject_key, manual_text), update (manual_text)
  on public.alert_summaries to authenticated;

drop policy if exists alert_summaries_anon_read on public.alert_summaries;
create policy alert_summaries_anon_read on public.alert_summaries
  for select to anon using (true);
drop policy if exists alert_summaries_admin_select on public.alert_summaries;
create policy alert_summaries_admin_select on public.alert_summaries
  for select to authenticated using (public.is_admin());
drop policy if exists alert_summaries_admin_insert on public.alert_summaries;
create policy alert_summaries_admin_insert on public.alert_summaries
  for insert to authenticated with check (public.is_admin());
drop policy if exists alert_summaries_admin_update on public.alert_summaries;
create policy alert_summaries_admin_update on public.alert_summaries
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Only changes made by a signed-in user are recorded: the job writes without auth.uid().
drop trigger if exists alert_summaries_admin_audit on public.alert_summaries;
create trigger alert_summaries_admin_audit after insert or update on public.alert_summaries
  for each row execute function public.admin_audit_trigger('subject_key');

-- One call for the panel: creates the row if the job has not yet, and a blank or null text goes
-- back to the automatic sentence. An upsert through PostgREST would need update rights on the key
-- columns. security invoker: the grants and policies above apply.
create or replace function public.admin_set_alert_summary(
  p_kind text, p_subject_key text, p_text text)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.alert_summaries (kind, subject_key, manual_text)
  values (p_kind, p_subject_key, nullif(btrim(p_text, E' \t\r\n'), ''))
  on conflict (kind, subject_key) do update set manual_text = excluded.manual_text;
$$;

revoke execute on function public.admin_set_alert_summary(text, text, text) from public, anon;
grant execute on function public.admin_set_alert_summary(text, text, text) to authenticated;

-- 4. The view: three columns at the end (same columns, same order, same grants) -------------------
-- description is the original one of the repo or the app, the fallback of D5; never the video's
-- (SPEC005).
create or replace view public.active_alerts with (security_invoker = true) as
select
  a.id,
  a.type,
  t.label,
  a.origin,
  a.title,
  a.source_name,
  a.source_url,
  a.published_at,
  a.expires_at,
  a.firmware_min,
  a.firmware_max,
  (t.weight * power(0.5, greatest(0, extract(epoch from now() - a.published_at) / 3600)
                         / s.half_life_hours))::numeric(8, 4) as alert_score,
  c.image_url,
  t.icon,
  t.tone,
  coalesce(m.manual_text, m.ai_text) as summary,
  case
    when m.manual_text is not null then 'manual'
    when m.ai_text is not null then 'ai'
  end as summary_origin,
  case a.subject_kind
    when 'repo' then r.description
    when 'app' then c.description
  end as description
from public.alerts a
join public.alert_types t on t.type = a.type
cross join public.alert_settings s
left join public.catalog_apps c on c.id = a.catalog_app_id
left join public.alert_summaries m
  on m.kind = a.subject_kind and m.subject_key = a.subject_key
left join public.github_repos r
  on a.subject_kind = 'repo' and lower(r.full_name) = a.subject_key
where a.active
  and not a.hidden
  and a.expires_at > now()
  and t.enabled;
