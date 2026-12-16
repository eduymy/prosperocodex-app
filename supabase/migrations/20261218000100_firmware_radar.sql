-- SPEC004 / T1–T2 — Firmware radar: verified compatibility matrix, radar query and signals.
-- Data comes from workers/config/firmware_matrix.yaml via the firmware-sync job (D1).

-- T1: tables ------------------------------------------------------------------------------
create table if not exists public.firmware_compat (
  id             text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name           text not null,
  kind           text not null check (kind in ('exploit', 'hen', 'payload')),
  repo_full_name text,
  firmware_min   numeric(5, 2) not null,
  firmware_max   numeric(5, 2),
  state          text not null check (state in ('works', 'partial', 'patched')),
  source_url     text not null check (source_url ~ '^https://'),
  verified_at    date not null,
  notes          text,
  updated_at     timestamptz not null default now(),
  constraint firmware_compat_range_check check (firmware_max is null or firmware_min <= firmware_max)
);

drop trigger if exists firmware_compat_set_updated_at on public.firmware_compat;
create trigger firmware_compat_set_updated_at
  before update on public.firmware_compat
  for each row execute function public.set_updated_at();

create table if not exists public.firmware_info (
  id                 int primary key default 1 check (id = 1),
  latest_firmware    numeric(5, 2) not null,
  latest_source_url  text not null check (latest_source_url ~ '^https://'),
  latest_verified_at date not null,
  stale_after_days   int not null check (stale_after_days > 0),
  updated_at         timestamptz not null default now()
);

drop trigger if exists firmware_info_set_updated_at on public.firmware_info;
create trigger firmware_info_set_updated_at
  before update on public.firmware_info
  for each row execute function public.set_updated_at();

-- T2: radar query -------------------------------------------------------------------------
-- Entries valid for `fw`; nothing when fw is beyond the latest published firmware.
create or replace function public.firmware_radar(fw numeric)
returns table (
  id             text,
  name           text,
  kind           text,
  repo_full_name text,
  firmware_min   numeric,
  firmware_max   numeric,
  state          text,
  source_url     text,
  verified_at    date,
  notes          text,
  stale          boolean,
  kind_order     int
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.name, c.kind, c.repo_full_name, c.firmware_min, c.firmware_max, c.state,
         c.source_url, c.verified_at, c.notes,
         c.verified_at < current_date - i.stale_after_days as stale,
         case c.kind when 'exploit' then 1 when 'hen' then 2 else 3 end as kind_order
  from public.firmware_compat c
  cross join public.firmware_info i
  where fw <= i.latest_firmware
    and public.is_valid_for_firmware(fw, c.firmware_min, c.firmware_max)
  order by kind_order, c.state = 'patched', c.name;
$$;

-- T2: unverified signals (D3) -------------------------------------------------------------
-- Releases of a matrix entry's repo, published after its verification, declaring a
-- different firmware range. Hints for re-verification, never confirmed compatibility.
create or replace view public.firmware_signals with (security_invoker = true) as
select
  c.id             as entry_id,
  c.repo_full_name as repo,
  d.title,
  d.source_url,
  d.published_at,
  d.firmware_min,
  d.firmware_max
from public.firmware_compat c
join public.documents d
  on d.source_kind = 'github'
 and split_part(d.external_id, ':', 1) = lower(c.repo_full_name)
 and split_part(d.external_id, ':', 2) = 'release'
where c.repo_full_name is not null
  and (d.firmware_min is not null or d.firmware_max is not null)
  and d.published_at > c.verified_at::timestamptz
  and (d.firmware_min is distinct from c.firmware_min
       or d.firmware_max is distinct from c.firmware_max);

-- Access control (same pattern as SPEC002/SPEC003) ----------------------------------------
alter table public.firmware_compat enable row level security;
alter table public.firmware_info   enable row level security;

revoke all on public.firmware_compat, public.firmware_info, public.firmware_signals
  from anon, authenticated;
grant select on public.firmware_compat, public.firmware_info, public.firmware_signals to anon;

drop policy if exists firmware_compat_anon_read on public.firmware_compat;
create policy firmware_compat_anon_read on public.firmware_compat for select to anon using (true);

drop policy if exists firmware_info_anon_read on public.firmware_info;
create policy firmware_info_anon_read on public.firmware_info for select to anon using (true);

revoke execute on function public.firmware_radar(numeric) from public, authenticated;
grant execute on function public.firmware_radar(numeric) to anon;
