-- SPEC006 / T1–T4 — Admin panel: admin role, audit log, discovery and review in the database,
-- pending YouTube channels, config_sync rules as triggers, legal list and admin RLS.
-- Backward compatible: only adds tables, columns, functions, constraints and policies.

-- T1: admin role (RF2) -------------------------------------------------------------------------
create table if not exists public.admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;
revoke all on public.admin_users from anon, authenticated;
-- No policies: only the SQL editor (postgres) manages admins.

-- security definer: the caller cannot read admin_users, the function can.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- T1: audit log (RF4) --------------------------------------------------------------------------
create table if not exists public.admin_audit (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  user_id    uuid,
  table_name text not null,
  row_key    text,
  action     text not null check (action in ('insert', 'update', 'delete')),
  before     jsonb,
  after      jsonb
);

create index if not exists admin_audit_at_idx on public.admin_audit (at desc);
create index if not exists admin_audit_table_idx on public.admin_audit (table_name, at desc);

-- Records changes made by a signed-in user only (workers write as postgres, without auth.uid()).
-- TG_ARGV[0] names the column used as human-readable key.
create or replace function public.admin_audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_row jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) - 'updated_at' end;
  new_row jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) - 'updated_at' end;
  key_col text := tg_argv[0];
begin
  if auth.uid() is null then
    return null;
  end if;
  if tg_op = 'UPDATE' and old_row = new_row then
    return null;
  end if;
  insert into public.admin_audit (user_id, table_name, row_key, action, before, after)
  values (auth.uid(), tg_table_name, coalesce(new_row, old_row) ->> key_col, lower(tg_op),
          old_row, new_row);
  return null;
end;
$$;

revoke execute on function public.admin_audit_trigger() from public, anon, authenticated;

alter table public.admin_audit enable row level security;
revoke all on public.admin_audit from anon, authenticated;
grant select on public.admin_audit to authenticated;
drop policy if exists admin_audit_admin_read on public.admin_audit;
create policy admin_audit_admin_read on public.admin_audit for select to authenticated
  using (public.is_admin());

-- T2: GitHub discovery in the database (RF5) ---------------------------------------------------
create table if not exists public.github_discovery_settings (
  id                    int primary key default 1 check (id = 1),
  max_age_days          int not null check (max_age_days > 0),
  max_results_per_query int not null check (max_results_per_query between 1 and 1000),
  min_stars             int not null check (min_stars >= 0),
  summary_limit         int not null check (summary_limit > 0),
  updated_at            timestamptz not null default now()
);

create table if not exists public.github_topic_groups (
  name       text primary key check (name ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  sensitive  boolean not null default false,
  topics     text[] not null check (
               cardinality(topics) > 0
               and array_to_string(topics, ',') ~ '^[a-z0-9_-]+(\+[a-z0-9_-]+)*(,[a-z0-9_-]+(\+[a-z0-9_-]+)*)*$'),
  enabled    boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.github_text_queries (
  id         uuid primary key default gen_random_uuid(),
  query      text not null check (length(btrim(query)) between 3 and 200),
  enabled    boolean not null default true,
  updated_at timestamptz not null default now()
);
create unique index if not exists github_text_queries_query_key
  on public.github_text_queries (lower(btrim(query)));

-- Current values of workers/config/github_repos.yaml (discovery section).
insert into public.github_discovery_settings (id, max_age_days, max_results_per_query, min_stars, summary_limit)
values (1, 180, 100, 10, 50)
on conflict (id) do nothing;

insert into public.github_topic_groups (name, sensitive, topics) values
  ('general', false, array['ps5', 'playstation5', 'ps5-jailbreak', 'ps5-homebrew', 'ps5homebrew',
     'prospero', 'ps5-payload', 'ps5-payload-sdk', 'elfldr', 'homebrew+ps5', 'webkit+ps5']),
  ('hen-kernel-exploits', false, array['hen', 'henenabler', 'etahen', 'onionhen', 'aniketoshen',
     'hyperhen', 'nexthen', 'kstuff', 'kstuff-lite', 'kstuff-ng', 'bd-jb', 'umtx2',
     'ps5-payload-manager', 'ps5-webkit-autoloader']),
  ('juegos-dumpers-formatos', true, array['itemzflow', 'ps5upload', 'shadowmountplus',
     'kraken-mount', 'ps5-dump-forge', 'ps5-app-dumper', 'ps5-self-pager', 'fpkg', 'ffpkg',
     'ffpfsc', 'mkpfs', 'ampr-emu', 'ampr-emu-ng', 'prosperostore', 'pkg-zone', 'ps5-ezremote-dpi']),
  ('temas', false, array['ps5-theme', 'zhithemes', 'psgfx', 'shellui']),
  ('emulacion-red', false, array['ps5sx2', 'crux2', 'pcsx2+ps5', 'nanodns', 'ftpsrv',
     'ps5debug-ng', 'garlic-savemgr', 'elf-arsenal', 'tom-ps5-usbnet']),
  ('trucos', true, array['ps5_cheats', 'ps-game-patch', 'ps-patch-system'])
on conflict (name) do nothing;

insert into public.github_text_queries (query) values
  ('ps5 homebrew in:name,description'),
  ('ps5 jailbreak in:name,description')
on conflict do nothing;

-- T2: seed of the retired YAML files (RF10) ----------------------------------------------------
-- Production already has these rows (SPEC002/SPEC005 syncs); a fresh database (local reset,
-- CI) gets them here. on conflict do nothing: never overwrites what the panel changed.
insert into public.github_repos (full_name, category, tracked) values
  ('phantomptr/ps5upload', 'game-manager', true),
  ('aydencharles/onionHEN', 'hen', true),
  ('mihawk-99/PS5_RetroArch', 'emulator', true),
  ('itsRealZhi/ZhiThemes', 'themes', true),
  ('Blaze414/ps5-theme', 'themes', true),
  ('Swordpdf/PS5SX2', 'emulator', true),
  ('Press5elect/Crux2', 'emulator', true),
  ('ntfargo/Relapse-Exploit', 'exploit', true),
  ('EchoStretch/kstuff-ng', 'payload', true),
  ('drakmor/ShadowMountPlus', 'game-manager', true)
on conflict do nothing;

insert into public.alert_settings (id, alert_ttl_days, half_life_hours, first_run_days,
                                   youtube_max_results, release_alert_categories, ps5_terms,
                                   other_platform_terms)
values (1, 7, 48, 14, 10, array['exploit', 'hen', 'payload'],
        array['ps5', 'playstation 5', 'prospero'],
        array['ps4', 'ps3', 'ps vita', 'vita', 'psp', 'switch', 'xbox'])
on conflict (id) do nothing;

insert into public.alert_types (type, label, weight, keywords) values
  ('warning',  'Aviso de riesgo',    1.6, array['should you update', 'don''t update', 'do not update', 'brick', 'bricked']),
  ('firmware', 'Firmware nuevo',     1.5, array['{fw} released', '{fw} out', 'firmware update', 'system software']),
  ('patch',    'Parche de Sony',     1.4, array['patched', 'patched by sony']),
  ('exploit',  'Exploit o HEN',      1.3, array['jailbreak', 'exploit', 'hen', 'kernel exploit', 'kstuff']),
  ('dns',      'Caída de DNS',       1.3, array['dns']),
  ('new_app',  'App homebrew nueva', 1.0, array[]::text[]),
  ('release',  'Nueva versión',      1.0, array['release', 'released']),
  ('video',    'Vídeo destacado',    0.8, array['jailbreak news', 'homebrew news'])
on conflict (type) do nothing;

insert into public.youtube_channels (channel_id, handle, name, uploads_playlist_id, review_note) values
  ('UCm9COMxXKm05BQWNv-IpyPg', '@moddedwarfare', 'MODDED WARFARE', 'UUm9COMxXKm05BQWNv-IpyPg',
   'Noticias semanales de jailbreak y homebrew de PS5; enlaza a repos de GitHub. Revisado 2026-12-16 (T1).'),
  ('UCCjHMUEzoCauYet8NG4sCog', '@mbcrump', 'Console Hacks & Homebrew | Michael Crump', 'UUCjHMUEzoCauYet8NG4sCog',
   'Un vídeo por herramienta o release de homebrew, con enlace al repo. Revisado 2026-12-16 (T1).'),
  ('UCDo_B4YcC7Q8THJaRcERIow', '@modmyps-l6v', 'Mod My PS', 'UUDo_B4YcC7Q8THJaRcERIow',
   'Noticias y guías de jailbreak de PS5 y PS4; el filtro de plataforma deja fuera lo que es solo de PS4. Revisado 2026-12-16 (T1).')
on conflict do nothing;

insert into public.catalog_sources (id, kind, name, repo, path, review_note) values
  ('prosperostore', 'prosperostore', 'ProsperoStore', 'darkxex/ps5-homebrew-catalog', 'apps',
   'Catálogo comunitario de apps nativas de PS5: sin binarios, cada ficha apunta al repo del desarrollador y tiene proceso de retirada por copyright. Solo informativo, sin enlaces de descarga (D11). Revisado 2026-12-16 (T1).'),
  ('ps5-theme-pldmgr', 'payload_manager', 'PS5 Themes (Payload Manager)', 'Blaze414/ps5-theme',
   'pldmgr/repository.json',
   'repository.json de PS5 Payload Manager del repo ya seguido Blaze414/ps5-theme. Revisado 2026-12-16 (T1).')
on conflict (id) do nothing;

-- T2: review columns and review functions (RF6) ------------------------------------------------
alter table public.github_candidates
  add column if not exists ignored_reason text,
  add column if not exists reviewed_at    timestamptz,
  add column if not exists reviewed_by    uuid references auth.users (id) on delete set null;

-- security invoker: runs with the caller's grants and RLS, plus an explicit admin check.
create or replace function public.admin_approve_candidate(candidate_id uuid, category text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  cand public.github_candidates;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  select * into cand from public.github_candidates where id = candidate_id;
  if not found then
    raise exception 'candidate % not found', candidate_id using errcode = 'P0002';
  end if;

  insert into public.github_repos (full_name, category, description, html_url, tracked)
  values (cand.full_name, category, cand.description, cand.html_url, true)
  on conflict (lower(full_name)) do update
    set category = excluded.category, tracked = true;

  update public.github_candidates
     set state = 'approved', ignored_reason = null, reviewed_at = now(), reviewed_by = auth.uid()
   where id = candidate_id;
end;
$$;

create or replace function public.admin_ignore_candidates(ids uuid[], reason text)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n int;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if reason is null or length(btrim(reason)) = 0 then
    raise exception 'a reason is required' using errcode = '22023';
  end if;
  update public.github_candidates
     set state = 'ignored', ignored_reason = btrim(reason), reviewed_at = now(),
         reviewed_by = auth.uid()
   where id = any(ids);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.admin_approve_candidate(uuid, text) from public, anon;
revoke execute on function public.admin_ignore_candidates(uuid[], text) from public, anon;
grant execute on function public.admin_approve_candidate(uuid, text) to authenticated;
grant execute on function public.admin_ignore_candidates(uuid[], text) to authenticated;

-- T3: pending YouTube channels (RF7) -----------------------------------------------------------
create table if not exists public.youtube_channel_requests (
  handle       text primary key check (handle ~ '^@[A-Za-z0-9._-]{3,100}$'),
  name         text not null check (length(btrim(name)) > 0),
  review_note  text not null check (length(btrim(review_note)) > 0),
  requested_at timestamptz not null default now(),
  last_error   text,
  updated_at   timestamptz not null default now()
);
create unique index if not exists youtube_channel_requests_handle_key
  on public.youtube_channel_requests (lower(handle));

-- T3: config_sync rules as triggers (RF8) ------------------------------------------------------
-- A different catalog behind the same id starts over (no "new app" flood either: the next
-- read is a first read again, so its apps are marked initial).
create or replace function public.catalog_sources_reset()
returns trigger
language plpgsql
security definer -- the admin has no direct delete on the derived tables
set search_path = ''
as $$
begin
  if (new.kind, new.repo, new.path) is distinct from (old.kind, old.repo, old.path) then
    delete from public.catalog_apps where source_id = old.id;
    new.last_sha := null;
  end if;
  return new;
end;
$$;

drop trigger if exists catalog_sources_reset on public.catalog_sources;
create trigger catalog_sources_reset
  before update of kind, repo, path on public.catalog_sources
  for each row execute function public.catalog_sources_reset();

-- Removing a channel removes its videos (and, by cascade, their alerts).
create or replace function public.youtube_channels_cleanup()
returns trigger
language plpgsql
security definer -- the admin has no direct delete on the derived tables
set search_path = ''
as $$
begin
  delete from public.documents
   where source_kind = 'youtube' and raw ->> 'channelId' = old.channel_id;
  return old;
end;
$$;

drop trigger if exists youtube_channels_cleanup on public.youtube_channels;
create trigger youtube_channels_cleanup
  after delete on public.youtube_channels
  for each row execute function public.youtube_channels_cleanup();

revoke execute on function public.catalog_sources_reset() from public, anon, authenticated;
revoke execute on function public.youtube_channels_cleanup() from public, anon, authenticated;

-- T3: legal list in the database (RF9) ---------------------------------------------------------
-- Same list as workers/src/workers/legal.py::BANNED_DOMAINS (a pytest checks they match).
create or replace function public.banned_domains()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'dlpsgame.com', 'nopaystation.com', 'psndl.net',
    'mega.nz', 'mega.io', 'mediafire.com', '1fichier.com', 'rapidgator.net', 'uptobox.com',
    'pixeldrain.com', 'gofile.io', 'krakenfiles.com', 'zippyshare.com',
    'thepiratebay.org', '1337x.to', 'rutracker.org'
  ]::text[];
$$;

-- The banned domain `url` belongs to (the domain itself or any subdomain), or null.
create or replace function public.banned_domain(url text)
returns text
language sql
immutable
set search_path = ''
as $$
  select d
    from unnest(public.banned_domains()) as d,
         lateral (select lower(rtrim(substring(url from '^[a-zA-Z][a-zA-Z0-9+.-]*://(?:[^@/?#]*@)?([^:/?#]+)'), '.')) as host) h
   where h.host = d or h.host like '%.' || d
   limit 1;
$$;

grant execute on function public.banned_domains() to anon, authenticated;
grant execute on function public.banned_domain(text) to anon, authenticated;

-- Second barrier for links shown on the site.
alter table public.alerts drop constraint if exists alerts_source_url_legal;
alter table public.alerts add constraint alerts_source_url_legal
  check (public.banned_domain(source_url) is null);
alter table public.catalog_apps drop constraint if exists catalog_apps_source_repo_legal;
alter table public.catalog_apps add constraint catalog_apps_source_repo_legal
  check (source_repo is null or public.banned_domain(source_repo) is null);

-- No free URLs in the panel: catalogs are always a GitHub repo and a relative path.
alter table public.catalog_sources drop constraint if exists catalog_sources_repo_format;
alter table public.catalog_sources add constraint catalog_sources_repo_format
  check (repo ~ '^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9._-]{1,100}$');
alter table public.catalog_sources drop constraint if exists catalog_sources_path_format;
alter table public.catalog_sources add constraint catalog_sources_path_format
  check (path ~ '^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$' and path !~ '(^|/)\.\.(/|$)');

-- updated_at on the new tables ------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['github_discovery_settings', 'github_topic_groups',
                           'github_text_queries', 'youtube_channel_requests'] loop
    execute format('drop trigger if exists %1$s_set_updated_at on public.%1$s', t);
    execute format('create trigger %1$s_set_updated_at before update on public.%1$s '
                   'for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- T4: admin RLS (RF3) --------------------------------------------------------------------------
alter table public.github_discovery_settings enable row level security;
alter table public.github_topic_groups       enable row level security;
alter table public.github_text_queries       enable row level security;
alter table public.youtube_channel_requests  enable row level security;
revoke all on public.github_discovery_settings, public.github_topic_groups,
              public.github_text_queries, public.youtube_channel_requests
  from anon, authenticated;

-- The admin reads every column (errors and internal state included) of these tables.
grant select on public.github_repos, public.github_candidates, public.github_discovery_settings,
                public.github_topic_groups, public.github_text_queries,
                public.youtube_channel_requests, public.alert_settings, public.alert_types,
                public.youtube_channels, public.catalog_sources, public.catalog_apps,
                public.alerts, public.active_alerts, public.score_settings,
                public.ingestion_runs, public.github_repo_snapshots, public.app_ranking
  to authenticated;

-- Writes, as narrow as each section of the panel needs.
grant insert (full_name, category, description, html_url, tracked),
      update (category, tracked)
  on public.github_repos to authenticated;
grant update (state, ignored_reason, reviewed_at, reviewed_by) on public.github_candidates to authenticated;
grant update (max_age_days, max_results_per_query, min_stars, summary_limit)
  on public.github_discovery_settings to authenticated;
grant insert, update, delete on public.github_topic_groups, public.github_text_queries,
                                public.youtube_channel_requests to authenticated;
grant update (alert_ttl_days, half_life_hours, first_run_days, youtube_max_results,
              release_alert_categories, ps5_terms, other_platform_terms)
  on public.alert_settings to authenticated;
grant update (label, weight, keywords, enabled) on public.alert_types to authenticated;
grant update (enabled, review_note, name), delete on public.youtube_channels to authenticated;
grant insert (id, kind, name, repo, path, enabled, review_note),
      update (kind, name, repo, path, enabled, review_note), delete
  on public.catalog_sources to authenticated;
grant update (hidden) on public.alerts to authenticated;
grant update (w_stars, w_commits, w_recency, recency_half_life_days, fallback_factor,
              trend_window_days)
  on public.score_settings to authenticated;

-- One admin policy per table and command; audit trigger on every editable table.
do $$
declare
  t   record;
  cmd text;
begin
  for t in
    select * from (values
      ('github_repos',              'full_name',  array['select', 'insert', 'update']),
      ('github_candidates',         'full_name',  array['select', 'update']),
      ('github_discovery_settings', 'id',         array['select', 'update']),
      ('github_topic_groups',       'name',       array['select', 'insert', 'update', 'delete']),
      ('github_text_queries',       'query',      array['select', 'insert', 'update', 'delete']),
      ('youtube_channel_requests',  'handle',     array['select', 'insert', 'update', 'delete']),
      ('alert_settings',            'id',         array['select', 'update']),
      ('alert_types',               'type',       array['select', 'update']),
      ('youtube_channels',          'handle',     array['select', 'update', 'delete']),
      ('catalog_sources',           'id',         array['select', 'insert', 'update', 'delete']),
      ('alerts',                    'dedupe_key', array['select', 'update']),
      ('score_settings',            'id',         array['select', 'update'])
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

-- Read-only tables for the admin (status and ranking pages).
do $$
declare t text;
begin
  foreach t in array array['catalog_apps', 'ingestion_runs', 'github_repo_snapshots'] loop
    execute format('drop policy if exists %1$s_admin_select on public.%1$s', t);
    execute format('create policy %1$s_admin_select on public.%1$s for select to authenticated '
                   'using (public.is_admin())', t);
  end loop;
end $$;
