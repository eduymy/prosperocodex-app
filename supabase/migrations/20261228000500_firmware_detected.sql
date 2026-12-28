-- SPEC017 / T1 — radar fed by tracked repos (RF1–RF3, D1–D7).
-- Additive and backward compatible: one nullable column, one table, one view, helper and public
-- functions. firmware_radar and firmware_signals are not touched.
-- Errors of admin_dismiss_detected: 42501 not admin; 22023 empty reason; P0002 not in the view.

-- RF1: which categories feed the radar (D4) ------------------------------------------------------
alter table public.repo_categories
  add column if not exists radar_kind text
  check (radar_kind in ('exploit', 'hen', 'payload'));

update public.repo_categories set radar_kind = slug
 where slug in ('exploit', 'hen', 'payload') and radar_kind is null;

-- The slug is fixed, but the radar type is edited from the panel (/admin/categorias).
grant insert (radar_kind), update (radar_kind) on public.repo_categories to authenticated;

-- Dismissals (D5, D7): per repo and per release; document_id null = repo without range --------------
create table if not exists public.firmware_detected_dismissals (
  id             uuid primary key default gen_random_uuid(),
  repo_full_name text not null check (btrim(repo_full_name) <> ''),
  document_id    uuid references public.documents (id) on delete cascade,
  reason         text not null check (length(reason) between 1 and 300 and btrim(reason) <> ''),
  dismissed_by   uuid default auth.uid(),
  dismissed_at   timestamptz not null default now()
);

-- null counts as a value: one dismissal per repo and release, and one for "no range".
create unique index if not exists firmware_detected_dismissals_key
  on public.firmware_detected_dismissals
  (lower(repo_full_name), coalesce(document_id, '00000000-0000-0000-0000-000000000000'::uuid));

alter table public.firmware_detected_dismissals enable row level security;
revoke all on public.firmware_detected_dismissals from anon, authenticated;
grant select, delete, insert (repo_full_name, document_id, reason)
  on public.firmware_detected_dismissals to authenticated;

drop policy if exists firmware_detected_dismissals_admin_select on public.firmware_detected_dismissals;
create policy firmware_detected_dismissals_admin_select on public.firmware_detected_dismissals
  for select to authenticated using (public.is_admin());
drop policy if exists firmware_detected_dismissals_admin_insert on public.firmware_detected_dismissals;
create policy firmware_detected_dismissals_admin_insert on public.firmware_detected_dismissals
  for insert to authenticated with check (public.is_admin());
drop policy if exists firmware_detected_dismissals_admin_delete on public.firmware_detected_dismissals;
create policy firmware_detected_dismissals_admin_delete on public.firmware_detected_dismissals
  for delete to authenticated using (public.is_admin());

drop trigger if exists firmware_detected_dismissals_admin_audit on public.firmware_detected_dismissals;
create trigger firmware_detected_dismissals_admin_audit
  after insert or update or delete on public.firmware_detected_dismissals
  for each row execute function public.admin_audit_trigger('id');

-- security definer: anon cannot read the dismissals (they hold admin reasons); the function only
-- answers "is this pair dismissed?".
create or replace function public.firmware_detected_dismissed(repo text, doc uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.firmware_detected_dismissals x
                  where lower(x.repo_full_name) = lower(repo)
                    and x.document_id is not distinct from doc);
$$;

revoke execute on function public.firmware_detected_dismissed(text, uuid) from public;
grant execute on function public.firmware_detected_dismissed(text, uuid) to anon, authenticated;

-- The panel reads the view as an authenticated user: needs the status column anon already reads.
grant select (status) on public.documents to authenticated;

-- RF2: the view --------------------------------------------------------------------------------
-- Releases: external_id = '<owner/repo lower>:release:<id>'; README: '<owner/repo lower>:readme'
-- (workers/github/sync.py). Per repo: latest active release with a range (D5); else the active
-- README with a range (D6); else one row without range (D7). A dismissal of the chosen row
-- (same repo and document_id, null with null) hides it.
create or replace view public.firmware_detected with (security_invoker = true) as
select
  r.full_name                       as repo_full_name,
  split_part(r.full_name, '/', 2)   as name,
  c.radar_kind                      as kind,
  d.firmware_min,
  d.firmware_max,
  d.source_url,
  d.published_at,
  d.firmware_source,
  d.id                              as document_id,
  case when d.id is null then 'none' else d.origin end as origin
from public.github_repos r
join public.repo_categories c on c.slug = r.category and c.radar_kind is not null
left join lateral (
  select x.* from (
    select 'release'::text as origin, rel.*
      from (select dd.id, dd.firmware_min, dd.firmware_max, dd.source_url, dd.published_at,
                   dd.firmware_source
              from public.documents dd
             where dd.source_kind = 'github'
               and split_part(dd.external_id, ':', 1) = lower(r.full_name)
               and split_part(dd.external_id, ':', 2) = 'release'
               and dd.status = 'active'
               and dd.firmware_min is not null
               and public.banned_domain(dd.source_url) is null
             order by dd.published_at desc nulls last, dd.id
             limit 1) rel
    union all
    select 'readme'::text, rd.*
      from (select dd.id, dd.firmware_min, dd.firmware_max, dd.source_url, dd.published_at,
                   dd.firmware_source
              from public.documents dd
             where dd.source_kind = 'github'
               and dd.external_id = lower(r.full_name) || ':readme'
               and dd.status = 'active'
               and dd.firmware_min is not null
               and public.banned_domain(dd.source_url) is null
             limit 1) rd
  ) x
  order by (x.origin = 'release') desc
  limit 1
) d on true
where r.tracked
  and not r.archived
  and not exists (select 1 from public.firmware_compat fc
                   where lower(fc.repo_full_name) = lower(r.full_name))
  and not public.firmware_detected_dismissed(r.full_name, d.id);

grant select on public.firmware_detected to anon, authenticated;

-- RF4: dismiss (admin) -------------------------------------------------------------------------
create or replace function public.admin_dismiss_detected(repo_full_name text, document_id uuid, reason text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if reason is null or length(btrim(reason)) = 0 then
    raise exception 'a reason is required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.firmware_detected v
                  where lower(v.repo_full_name) = lower(admin_dismiss_detected.repo_full_name)
                    and v.document_id is not distinct from admin_dismiss_detected.document_id) then
    raise exception 'nothing detected for % / %', repo_full_name, document_id using errcode = 'P0002';
  end if;
  insert into public.firmware_detected_dismissals (repo_full_name, document_id, reason)
  select v.repo_full_name, v.document_id, btrim(admin_dismiss_detected.reason)
    from public.firmware_detected v
   where lower(v.repo_full_name) = lower(admin_dismiss_detected.repo_full_name)
     and v.document_id is not distinct from admin_dismiss_detected.document_id;
end;
$$;

revoke execute on function public.admin_dismiss_detected(text, uuid, text) from public, anon;
grant execute on function public.admin_dismiss_detected(text, uuid, text) to authenticated;

-- RF3: public radar functions -------------------------------------------------------------------
create or replace function public.firmware_detected_radar(fw numeric)
returns table (
  repo_full_name  text,
  name            text,
  kind            text,
  firmware_min    numeric,
  firmware_max    numeric,
  source_url      text,
  published_at    timestamptz,
  firmware_source text,
  origin          text,
  kind_order      int
)
language sql
stable
security invoker
set search_path = ''
as $$
  select v.repo_full_name, v.name, v.kind, v.firmware_min, v.firmware_max, v.source_url,
         v.published_at, v.firmware_source, v.origin,
         case v.kind when 'exploit' then 1 when 'hen' then 2 else 3 end as kind_order
    from public.firmware_detected v
   where v.origin in ('release', 'readme')
     and public.is_valid_for_firmware(fw, v.firmware_min, v.firmware_max)
   order by kind_order, v.published_at desc nulls last, v.repo_full_name;
$$;

create or replace function public.firmware_unranged_radar()
returns table (
  repo_full_name text,
  name           text,
  kind           text,
  kind_order     int
)
language sql
stable
security invoker
set search_path = ''
as $$
  select v.repo_full_name, v.name, v.kind,
         case v.kind when 'exploit' then 1 when 'hen' then 2 else 3 end as kind_order
    from public.firmware_detected v
   where v.origin = 'none'
   order by kind_order, v.repo_full_name;
$$;

revoke execute on function public.firmware_detected_radar(numeric) from public;
revoke execute on function public.firmware_unranged_radar() from public;
grant execute on function public.firmware_detected_radar(numeric) to anon, authenticated;
grant execute on function public.firmware_unranged_radar() to anon, authenticated;
