-- SPEC023 / T1 — radar with every category (RF1, RF2, RNF1).
-- Additive and backward compatible: firmware_detected, firmware_detected_radar,
-- firmware_unranged_radar and firmware_radar do not change (the published web reads them); the new
-- web uses radar_detected, radar_verified, radar_detected_for and radar_unranged.
-- repo_categories.radar_kind stays, unused by the new objects.

-- T2 (extraction): version of the firmware rules that analysed the document; null = older rules.
alter table public.documents add column if not exists firmware_rules_version smallint;

-- RF2: matrix --------------------------------------------------------------------------------------
-- The kind is the repo category. A category used by the matrix cannot be deleted (23503).
alter table public.firmware_compat drop constraint if exists firmware_compat_kind_check;
alter table public.firmware_compat drop constraint if exists firmware_compat_kind_fkey;
alter table public.firmware_compat add constraint firmware_compat_kind_fkey
  foreign key (kind) references public.repo_categories (slug)
  on update cascade on delete restrict;

-- "Up to 13.60" (D5): no minimum, but at least one limit. firmware_compat_range_check still holds.
alter table public.firmware_compat alter column firmware_min drop not null;
alter table public.firmware_compat drop constraint if exists firmware_compat_bounds_check;
alter table public.firmware_compat add constraint firmware_compat_bounds_check
  check (firmware_min is not null or firmware_max is not null);

-- RF1: view ----------------------------------------------------------------------------------------
-- security definer: anon and authenticated cannot read documents.raw; this exposes only the tag of
-- a GitHub release, already public in its source_url.
create or replace function public.document_release_tag(doc uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select d.raw ->> 'tag_name' from public.documents d
   where d.id = doc and d.source_kind = 'github' and split_part(d.external_id, ':', 2) = 'release';
$$;

revoke execute on function public.document_release_tag(uuid) from public;
grant execute on function public.document_release_tag(uuid) to anon, authenticated;

-- Same rules as firmware_detected, except: every category, and a range with only one limit counts.
create or replace view public.radar_detected with (security_invoker = true) as
select
  r.full_name                       as repo_full_name,
  split_part(r.full_name, '/', 2)   as name,
  c.slug                            as kind,
  d.firmware_min,
  d.firmware_max,
  d.source_url,
  d.published_at,
  d.firmware_source,
  d.id                              as document_id,
  case when d.id is null then 'none' else d.origin end as origin,
  c.label                           as kind_label,
  c.sort_order                      as kind_order,
  r.latest_release_tag,
  r.latest_release_at,
  case when d.origin = 'release'
       then coalesce(public.document_release_tag(d.id) = r.latest_release_tag, false)
  end                               as from_latest_release
from public.github_repos r
join public.repo_categories c on c.slug = r.category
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
               and (dd.firmware_min is not null or dd.firmware_max is not null)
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
               and (dd.firmware_min is not null or dd.firmware_max is not null)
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

revoke all on public.radar_detected from anon, authenticated;
grant select on public.radar_detected to anon, authenticated;

-- RF1: public functions ----------------------------------------------------------------------------
-- firmware_radar plus the category and the latest release of the entry's repo, ordered by category.
create or replace function public.radar_verified(fw numeric)
returns table (
  id                 text,
  name               text,
  kind               text,
  repo_full_name     text,
  firmware_min       numeric,
  firmware_max       numeric,
  state              text,
  source_url         text,
  verified_at        date,
  notes              text,
  stale              boolean,
  kind_label         text,
  kind_order         int,
  latest_release_tag text,
  latest_release_at  timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select v.id, v.name, v.kind, v.repo_full_name, v.firmware_min, v.firmware_max, v.state,
         v.source_url, v.verified_at, v.notes, v.stale, c.label, c.sort_order,
         r.latest_release_tag, r.latest_release_at
    from public.firmware_radar(fw) v
    join public.repo_categories c on c.slug = v.kind
    left join public.github_repos r on lower(r.full_name) = lower(v.repo_full_name)
   order by c.sort_order, c.slug, v.state = 'patched', v.name;
$$;

create or replace function public.radar_detected_for(fw numeric)
returns table (
  repo_full_name      text,
  name                text,
  kind                text,
  firmware_min        numeric,
  firmware_max        numeric,
  source_url          text,
  published_at        timestamptz,
  firmware_source     text,
  origin              text,
  kind_label          text,
  kind_order          int,
  latest_release_tag  text,
  latest_release_at   timestamptz,
  from_latest_release boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select v.repo_full_name, v.name, v.kind, v.firmware_min, v.firmware_max, v.source_url,
         v.published_at, v.firmware_source, v.origin, v.kind_label, v.kind_order,
         v.latest_release_tag, v.latest_release_at, v.from_latest_release
    from public.radar_detected v
   where v.origin in ('release', 'readme')
     and public.is_valid_for_firmware(fw, v.firmware_min, v.firmware_max)
   order by v.kind_order, v.kind, v.published_at desc nulls last, v.repo_full_name;
$$;

create or replace function public.radar_unranged()
returns table (
  repo_full_name     text,
  name               text,
  kind               text,
  kind_label         text,
  kind_order         int,
  latest_release_tag text,
  latest_release_at  timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select v.repo_full_name, v.name, v.kind, v.kind_label, v.kind_order,
         v.latest_release_tag, v.latest_release_at
    from public.radar_detected v
   where v.origin = 'none'
   order by v.kind_order, v.kind, v.repo_full_name;
$$;

-- Same access as the functions they replace (radar_verified like firmware_radar: anon only).
revoke execute on function public.radar_verified(numeric) from public, authenticated;
grant execute on function public.radar_verified(numeric) to anon;
revoke execute on function public.radar_detected_for(numeric) from public;
revoke execute on function public.radar_unranged() from public;
grant execute on function public.radar_detected_for(numeric) to anon, authenticated;
grant execute on function public.radar_unranged() to anon, authenticated;

-- Dismiss (admin): same signature and errors; the pair may come from either view --------------------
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
  insert into public.firmware_detected_dismissals (repo_full_name, document_id, reason)
  select v.repo_full_name, v.document_id, btrim(admin_dismiss_detected.reason)
    from (select o.repo_full_name, o.document_id from public.firmware_detected o
          union
          select n.repo_full_name, n.document_id from public.radar_detected n) v
   where lower(v.repo_full_name) = lower(admin_dismiss_detected.repo_full_name)
     and v.document_id is not distinct from admin_dismiss_detected.document_id;
  if not found then
    raise exception 'nothing detected for % / %', repo_full_name, document_id using errcode = 'P0002';
  end if;
end;
$$;
