-- SPEC029 / T1 — what to review when a firmware comes out (RF1, RF2, RF4, RNF1).
-- Additive and backward compatible: a new table, view and two functions; nothing existing changes.
-- Errors: 42501 not admin; 22023 invalid argument; FW003 the latest firmware is not the one the
-- caller saw; P0002 batch not found; 55000 batch already undone.

-- 1. "Sigue sin soporte" decisions (RF2) -----------------------------------------------------------------
-- One row per entry and batch. A decision holds while the latest firmware and the maximum of the
-- entry are the ones reviewed. Undoing marks the row, so the history keeps both.
create table if not exists public.firmware_reviews (
  batch_id        uuid not null,
  entry_id        text not null references public.firmware_compat (id) on delete cascade,
  name            text not null,                   -- of the entry then, for the history
  latest_firmware numeric(5, 2) not null,
  firmware_max    numeric(5, 2) not null,
  reviewed_at     timestamptz not null default now(),
  reviewed_by     uuid references auth.users (id) on delete set null,
  undone_at       timestamptz,
  undone_by       uuid references auth.users (id) on delete set null,
  primary key (batch_id, entry_id)
);

create unique index if not exists firmware_reviews_active_key
  on public.firmware_reviews (entry_id, latest_firmware, firmware_max) where undone_at is null;

alter table public.firmware_reviews enable row level security;
revoke all on public.firmware_reviews from anon, authenticated;
-- Read only for the admin: only the functions below write.
grant select on public.firmware_reviews to authenticated;
drop policy if exists firmware_reviews_admin_select on public.firmware_reviews;
create policy firmware_reviews_admin_select on public.firmware_reviews
  for select to authenticated using (public.is_admin());

-- RF4. Not on delete: rows only disappear with their entry, whose deletion is already audited.
drop trigger if exists firmware_reviews_admin_audit on public.firmware_reviews;
create trigger firmware_reviews_admin_audit after insert or update on public.firmware_reviews
  for each row execute function public.admin_audit_trigger('entry_id');

-- 2. The list (RF1) --------------------------------------------------------------------------------
-- Matrix entries whose maximum is below the latest firmware, whatever their state (a legacy
-- "patched" one included), without a current decision. "En adelante" (null maximum) is never in.
-- Empty for anyone but the admin. security_invoker: the caller's RLS applies.
create or replace view public.firmware_review_queue with (security_invoker = true) as
select
  c.id,
  c.name,
  c.kind,
  k.label           as kind_label,
  k.sort_order      as kind_order,
  c.repo_full_name,
  c.firmware_min,
  c.firmware_max,
  c.state,
  c.source_url,
  c.verified_at,
  c.notes,
  i.latest_firmware,
  r.latest_release_tag,
  r.latest_release_at,
  (select d.source_url
     from public.documents d
    where d.source_kind = 'github'
      and split_part(d.external_id, ':', 1) = lower(r.full_name)
      and split_part(d.external_id, ':', 2) = 'release'
      and public.document_release_tag(d.id) = r.latest_release_tag
      and public.banned_domain(d.source_url) is null
    order by d.published_at desc nulls last, d.id
    limit 1)        as latest_release_url
from public.firmware_compat c
join public.firmware_info i on i.id = 1
join public.repo_categories k on k.slug = c.kind
left join public.github_repos r on lower(r.full_name) = lower(c.repo_full_name)
where (select public.is_admin())
  and c.firmware_max < i.latest_firmware
  and not exists (select 1 from public.firmware_reviews v
                   where v.entry_id = c.id
                     and v.latest_firmware = i.latest_firmware
                     and v.firmware_max = c.firmware_max
                     and v.undone_at is null);

revoke all on public.firmware_review_queue from anon, authenticated;
grant select on public.firmware_review_queue to authenticated;

-- 3. Batch and undo --------------------------------------------------------------------------------
-- seen_firmware: the latest firmware the page showed. items: [{"id": text, "firmware_max": number}],
-- 1 to 100, with the maximum the page showed. One row back per distinct id:
-- kept | already_resolved | changed | not_below | not_found.
-- batch_id is null on every row when nothing was kept.
create or replace function public.admin_keep_firmware_batch(seen_firmware numeric, items jsonb)
returns table (batch_id uuid, entry_id text, name text, result text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  item    record;
  entry   public.firmware_compat;
  latest  numeric;
  batch   uuid := gen_random_uuid();
  opened  boolean := false;
  rows    jsonb := '[]';
  outcome text;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if seen_firmware is null then
    raise exception 'the firmware seen is required' using errcode = '22023';
  end if;
  if items is null or jsonb_typeof(items) <> 'array' then
    raise exception 'items must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(items) not between 1 and 100 then
    raise exception 'between 1 and 100 items' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(items) as e
              where coalesce(jsonb_typeof(e -> 'id'), '') <> 'string'
                 or btrim(e ->> 'id') = ''
                 or coalesce(e ->> 'firmware_max', '') !~ '^[0-9]{1,3}(\.[0-9]{1,2})?$') then
    raise exception 'every item needs an entry id and its firmware_max' using errcode = '22023';
  end if;

  -- Locked until the end: the latest firmware cannot change in the middle of the batch.
  select i.latest_firmware into latest from public.firmware_info i where i.id = 1 for share;
  if latest is distinct from seen_firmware then
    raise exception 'firmware_latest_changed: the latest firmware is %, not %', latest, seen_firmware
      using errcode = 'FW003';
  end if;

  for item in
    select distinct on (e.value ->> 'id')
           e.value ->> 'id' as id, (e.value ->> 'firmware_max')::numeric as seen_max, e.n
      from jsonb_array_elements(items) with ordinality as e(value, n)
     order by e.value ->> 'id', e.n
  loop
    select * into entry from public.firmware_compat c where c.id = item.id for update;
    if not found then
      outcome := 'not_found';
    elsif entry.firmware_max is distinct from item.seen_max then
      outcome := 'changed';
    elsif entry.firmware_max >= latest then
      outcome := 'not_below';
    elsif exists (select 1 from public.firmware_reviews v
                   where v.entry_id = entry.id and v.latest_firmware = latest
                     and v.firmware_max = entry.firmware_max and v.undone_at is null) then
      outcome := 'already_resolved';
    else
      insert into public.firmware_reviews
        (batch_id, entry_id, name, latest_firmware, firmware_max, reviewed_by)
      values (batch, entry.id, entry.name, latest, entry.firmware_max, auth.uid());
      opened := true;
      outcome := 'kept';
    end if;
    rows := rows || jsonb_build_object('n', item.n, 'id', item.id, 'name', entry.name, 'result', outcome);
  end loop;

  return query
    select case when opened then batch end, e ->> 'id', e ->> 'name', e ->> 'result'
      from jsonb_array_elements(rows) as e
     order by (e ->> 'n')::int;
end;
$$;

-- reopened (back in the list) | changed (the decision no longer held: another latest firmware or
-- another maximum since). Entries deleted since the batch give no row.
create or replace function public.admin_undo_firmware_batch(batch uuid)
returns table (entry_id text, name text, result text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  perform 1 from public.firmware_reviews v where v.batch_id = batch for update;
  if not found then
    raise exception 'batch % not found', batch using errcode = 'P0002';
  end if;

  return query
  with undone as (
    update public.firmware_reviews v
       set undone_at = now(), undone_by = auth.uid()
     where v.batch_id = batch and v.undone_at is null
    returning v.entry_id, v.name, v.latest_firmware, v.firmware_max
  )
  select u.entry_id, u.name,
         case when u.latest_firmware = i.latest_firmware and u.firmware_max = c.firmware_max
              then 'reopened' else 'changed' end
    from undone u
    join public.firmware_compat c on c.id = u.entry_id
    join public.firmware_info i on i.id = 1
   order by u.entry_id;

  if not found then
    raise exception 'batch % is already undone', batch using errcode = '55000';
  end if;
end;
$$;

revoke execute on function public.admin_keep_firmware_batch(numeric, jsonb) from public, anon;
revoke execute on function public.admin_undo_firmware_batch(uuid) from public, anon;
grant execute on function public.admin_keep_firmware_batch(numeric, jsonb) to authenticated;
grant execute on function public.admin_undo_firmware_batch(uuid) to authenticated;
