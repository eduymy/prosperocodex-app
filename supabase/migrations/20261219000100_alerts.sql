-- SPEC005 / T3–T4 — Scene alerts: configuration (editable by the future admin panel, D8),
-- catalog apps, alerts and the active_alerts view with time-decay (RF3, RF6, RF8, RF10).
-- Until SPEC006, configuration rows come from workers/config/alerts.yaml (alerts-config-sync).

-- T3: configuration -------------------------------------------------------------------------
create table if not exists public.alert_settings (
  id                       int primary key default 1 check (id = 1),
  alert_ttl_days           int not null check (alert_ttl_days > 0),
  half_life_hours          numeric(6, 2) not null check (half_life_hours > 0),
  first_run_days           int not null check (first_run_days > 0),
  youtube_max_results      int not null check (youtube_max_results between 1 and 50),
  release_alert_categories text[] not null default '{}',
  ps5_terms                text[] not null default '{}',
  other_platform_terms     text[] not null default '{}',
  updated_at               timestamptz not null default now()
);

create table if not exists public.alert_types (
  type       text primary key
             check (type in ('firmware', 'exploit', 'patch', 'warning', 'dns', 'release',
                             'new_app', 'video')),
  label      text not null,
  weight     numeric(4, 2) not null check (weight > 0),
  keywords   text[] not null default '{}',
  enabled    boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.youtube_channels (
  channel_id          text primary key,
  handle              text not null,
  name                text not null,
  uploads_playlist_id text not null,
  enabled             boolean not null default true,
  review_note         text not null,
  last_video_at       timestamptz,
  last_error          text,
  updated_at          timestamptz not null default now()
);

create unique index if not exists youtube_channels_handle_key on public.youtube_channels (lower(handle));

create table if not exists public.catalog_sources (
  id          text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  kind        text not null check (kind in ('prosperostore', 'payload_manager')),
  name        text not null,
  repo        text not null,
  path        text not null,
  enabled     boolean not null default true,
  review_note text not null,
  last_sha    text,
  last_error  text,
  updated_at  timestamptz not null default now()
);

-- T3: data ----------------------------------------------------------------------------------
create table if not exists public.catalog_apps (
  id                 uuid primary key default gen_random_uuid(),
  source_id          text not null references public.catalog_sources (id) on delete cascade,
  app_key            text not null,
  name               text not null,
  author             text,
  version            text,
  category           text,
  description        text,
  source_repo        text check (source_repo ~ '^https://'),
  -- Internal: blob sha of the record (re-download only what changed) and whether the app was
  -- already listed on the first read of its source (those never raise a "new app" alert).
  blob_sha           text,
  initial            boolean not null default false,
  first_seen_at      timestamptz not null default now(),
  version_changed_at timestamptz,
  raw                jsonb,
  updated_at         timestamptz not null default now(),
  constraint catalog_apps_source_app_key unique (source_id, app_key)
);

create table if not exists public.alerts (
  id             uuid primary key default gen_random_uuid(),
  dedupe_key     text not null unique,
  type           text not null references public.alert_types (type) on delete cascade,
  origin         text not null check (origin in ('github', 'catalog', 'youtube', 'radar')),
  title          text not null,
  source_name    text not null,
  source_url     text not null check (source_url ~ '^https://'),
  published_at   timestamptz not null,
  expires_at     timestamptz not null,
  document_id    uuid references public.documents (id) on delete cascade,
  catalog_app_id uuid references public.catalog_apps (id) on delete cascade,
  firmware_min   numeric(5, 2),
  firmware_max   numeric(5, 2),
  active         boolean not null default true,
  hidden         boolean not null default false, -- set by the admin panel (SPEC006)
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists alerts_active_expires_idx on public.alerts (active, expires_at desc);

do $$
declare t text;
begin
  foreach t in array array['alert_settings', 'alert_types', 'youtube_channels', 'catalog_sources',
                           'catalog_apps', 'alerts'] loop
    execute format('drop trigger if exists %1$s_set_updated_at on public.%1$s', t);
    execute format('create trigger %1$s_set_updated_at before update on public.%1$s '
                   'for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- T4: active alerts with time-decay (RF10, D7) ---------------------------------------------
-- The score is computed at read time from the current configuration, so a weight change in
-- alert_types reorders alerts without reprocessing anything.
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
                         / s.half_life_hours))::numeric(8, 4) as alert_score
from public.alerts a
join public.alert_types t on t.type = a.type
cross join public.alert_settings s
where a.active
  and not a.hidden
  and a.expires_at > now()
  and t.enabled;

-- Access control (same pattern as SPEC002–SPEC004) ----------------------------------------
alter table public.alert_settings   enable row level security;
alter table public.alert_types      enable row level security;
alter table public.youtube_channels enable row level security;
alter table public.catalog_sources  enable row level security;
alter table public.catalog_apps     enable row level security;
alter table public.alerts           enable row level security;

revoke all on public.alert_settings, public.alert_types, public.youtube_channels,
              public.catalog_sources, public.catalog_apps, public.alerts, public.active_alerts
  from anon, authenticated;

grant select on public.alert_settings, public.alert_types, public.alerts, public.active_alerts
  to anon;
-- Internal state (errors, shas, raw payloads) stays private.
grant select (channel_id, handle, name, uploads_playlist_id, enabled, review_note, last_video_at,
              updated_at)
  on public.youtube_channels to anon;
grant select (id, kind, name, repo, path, enabled, review_note, updated_at)
  on public.catalog_sources to anon;
grant select (id, source_id, app_key, name, author, version, category, description, source_repo,
              first_seen_at, version_changed_at, updated_at)
  on public.catalog_apps to anon;

do $$
declare t text;
begin
  foreach t in array array['alert_settings', 'alert_types', 'youtube_channels', 'catalog_sources',
                           'catalog_apps', 'alerts'] loop
    execute format('drop policy if exists %1$s_anon_read on public.%1$s', t);
    execute format('create policy %1$s_anon_read on public.%1$s for select to anon using (true)', t);
  end loop;
end $$;
