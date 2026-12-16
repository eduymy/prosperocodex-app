-- SPEC011 / T1–T3 — Firmware matrix in the admin panel: admin RLS and audit, validation rules
-- in the database, dismissed signals and the initial data of the retired YAML.
-- Backward compatible: only adds grants, policies, constraints, triggers, a table, a function and
-- a filter on the firmware_signals view (same columns, same order).

-- T3: initial data (RF6) ------------------------------------------------------------------------
-- Production already has these rows (firmware-sync); a fresh database gets them here.
-- on conflict do nothing: never overwrites what the panel changed. Inserted before the new
-- constraints and triggers so they also validate this data.
insert into public.firmware_info (id, latest_firmware, latest_source_url, latest_verified_at, stale_after_days)
values (1, 14.42,
        'https://www.playstationlifestyle.net/2026/12/15/ps5-system-update-december-14-15-2026-patch-notes',
        date '2026-12-16', 30)
on conflict (id) do nothing;

insert into public.firmware_compat
  (id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at, notes)
values
  ('relapse-exploit', 'Relapse Exploit', 'exploit', 'ntfargo/Relapse-Exploit', 7.00, 13.60, 'works',
   'https://github.com/ntfargo/Relapse-Exploit', date '2026-12-16',
   'Cadena WebKit + kernel. El README avisa de que el navegador puede necesitar varios intentos y de que la fase de kernel puede colgar la consola. Repo archivado.'),
  ('kstuff-ng', 'kstuff-ng', 'payload', 'EchoStretch/kstuff-ng', 1.00, 13.60, 'works',
   'https://github.com/EchoStretch/kstuff-ng/releases/tag/v1.05', date '2026-12-16',
   'Necesita un exploit y un loader previos. En retail 1.05, 1.10, 1.11 y 1.13 el gestor de FPKG está desactivado.')
on conflict (id) do nothing;

-- T2: validation rules (RF3) --------------------------------------------------------------------
-- Legal rule 5: no source may point to a banned domain.
alter table public.firmware_compat drop constraint if exists firmware_compat_source_url_legal;
alter table public.firmware_compat add constraint firmware_compat_source_url_legal
  check (not (public.banned_domain(source_url) is not null));
alter table public.firmware_info drop constraint if exists firmware_info_source_url_legal;
alter table public.firmware_info add constraint firmware_info_source_url_legal
  check (not (public.banned_domain(latest_source_url) is not null));

-- Verification dates cannot be in the future. current_date is not immutable: trigger, not CHECK.
-- "Today" is the admin's day (Europe/Madrid), the same day the panel puts in its forms; the
-- database runs in UTC. errcode FW001; the message names the column so the web can map it.
create or replace function public.firmware_check_verified_not_future()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  d    date;
  col  text := tg_argv[0];
begin
  d := (to_jsonb(new) ->> col)::date;
  if d > (now() at time zone 'Europe/Madrid')::date then
    raise exception 'firmware_verified_future: % cannot be in the future (%)', col, d
      using errcode = 'FW001', column = col;
  end if;
  return new;
end;
$$;

drop trigger if exists firmware_compat_verified_not_future on public.firmware_compat;
create trigger firmware_compat_verified_not_future
  before insert or update of verified_at on public.firmware_compat
  for each row execute function public.firmware_check_verified_not_future('verified_at');

drop trigger if exists firmware_info_verified_not_future on public.firmware_info;
create trigger firmware_info_verified_not_future
  before insert or update of latest_verified_at on public.firmware_info
  for each row execute function public.firmware_check_verified_not_future('latest_verified_at');

-- A matrix entry may only name a tracked repo (case-insensitive). Only checked when the repo is
-- set or changed: untracking a repo later does not break edits to its entries. errcode FW002.
-- security definer: the check must not depend on the caller's RLS over github_repos.
create or replace function public.firmware_compat_repo_tracked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.repo_full_name is not null
     and not exists (select 1 from public.github_repos r
                      where lower(r.full_name) = lower(new.repo_full_name) and r.tracked) then
    raise exception 'firmware_repo_not_tracked: repo % is not a tracked repository', new.repo_full_name
      using errcode = 'FW002', column = 'repo_full_name';
  end if;
  return new;
end;
$$;

drop trigger if exists firmware_compat_repo_tracked on public.firmware_compat;
create trigger firmware_compat_repo_tracked
  before insert or update of repo_full_name on public.firmware_compat
  for each row execute function public.firmware_compat_repo_tracked();

revoke execute on function public.firmware_check_verified_not_future() from public, anon, authenticated;
revoke execute on function public.firmware_compat_repo_tracked() from public, anon, authenticated;

-- T3: dismissed signals (RF4) -------------------------------------------------------------------
create table if not exists public.firmware_signal_dismissals (
  entry_id     text not null references public.firmware_compat (id) on delete cascade,
  source_url   text not null,
  reason       text not null check (length(reason) between 1 and 300 and btrim(reason) <> ''),
  dismissed_at timestamptz not null default now(),
  dismissed_by uuid default auth.uid(),
  primary key (entry_id, source_url)
);

alter table public.firmware_signal_dismissals enable row level security;
revoke all on public.firmware_signal_dismissals from anon, authenticated;

-- security definer: the view runs with the caller's rights (security_invoker) and anon cannot
-- read the dismissals (they hold admin reasons). The function exposes only "is this signal
-- dismissed?" for a given pair, nothing else.
create or replace function public.firmware_signal_dismissed(entry text, url text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.firmware_signal_dismissals
                  where entry_id = entry and source_url = url);
$$;

revoke execute on function public.firmware_signal_dismissed(text, text) from public;
grant execute on function public.firmware_signal_dismissed(text, text) to anon, authenticated;

-- Same view as SPEC004 (columns and order), minus the dismissed signals.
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
       or d.firmware_max is distinct from c.firmware_max)
  and not public.firmware_signal_dismissed(c.id, d.source_url);

-- T1: admin RLS and audit (RF1, RF2) ------------------------------------------------------------
-- The panel reads the public matrix and the signals as an authenticated user: same public data
-- anon already reads (documents: only the columns the view needs).
grant select on public.firmware_compat, public.firmware_info, public.firmware_signals to authenticated;
grant select (id, source_kind, external_id, source_url, title, published_at, firmware_min, firmware_max)
  on public.documents to authenticated;

drop policy if exists firmware_compat_auth_read on public.firmware_compat;
create policy firmware_compat_auth_read on public.firmware_compat for select to authenticated using (true);
drop policy if exists firmware_info_auth_read on public.firmware_info;
create policy firmware_info_auth_read on public.firmware_info for select to authenticated using (true);
drop policy if exists documents_auth_read on public.documents;
create policy documents_auth_read on public.documents for select to authenticated using (true);

-- Column grants: no writes to updated_at or to the primary key of an existing entry.
grant insert (id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url,
              verified_at, notes),
      update (name, kind, repo_full_name, firmware_min, firmware_max, state, source_url,
              verified_at, notes),
      delete
  on public.firmware_compat to authenticated;
grant update (latest_firmware, latest_source_url, latest_verified_at, stale_after_days)
  on public.firmware_info to authenticated;
-- dismissed_at and dismissed_by come from the defaults, they cannot be spoofed.
grant select, delete, insert (entry_id, source_url, reason) on public.firmware_signal_dismissals to authenticated;

do $$
declare
  t   record;
  cmd text;
begin
  for t in
    select * from (values
      ('firmware_compat',           'id',       array['insert', 'update', 'delete']),
      ('firmware_info',             'id',       array['update']),
      ('firmware_signal_dismissals', 'entry_id', array['select', 'insert', 'delete'])
    ) as v(name, key_col, cmds)
  loop
    foreach cmd in array t.cmds loop
      execute format('drop policy if exists %1$s_admin_%2$s on public.%1$s', t.name, cmd);
      execute format(
        'create policy %1$s_admin_%2$s on public.%1$s for %2$s to authenticated %3$s',
        t.name, cmd,
        case cmd
          when 'insert' then 'with check (public.is_admin())'
          when 'update' then 'using (public.is_admin()) with check (public.is_admin())'
          else 'using (public.is_admin())'
        end);
    end loop;
    execute format('drop trigger if exists %1$s_admin_audit on public.%1$s', t.name);
    execute format('create trigger %1$s_admin_audit after insert or update or delete on public.%1$s '
                   'for each row execute function public.admin_audit_trigger(%2$L)',
                   t.name, t.key_col);
  end loop;
end $$;
