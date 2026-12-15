-- SPEC003 / T1–T2 — Activity score: configurable weights and the app_ranking view.

-- T1: single-row settings table. Changed only through migrations (AGENTS.md).
create table if not exists public.score_settings (
  id                     int primary key default 1 check (id = 1),
  w_stars                numeric(4, 2) not null check (w_stars >= 0),
  w_commits              numeric(4, 2) not null check (w_commits >= 0),
  w_recency              numeric(4, 2) not null check (w_recency >= 0),
  recency_half_life_days numeric(6, 2) not null check (recency_half_life_days > 0),
  fallback_factor        numeric(4, 2) not null check (fallback_factor between 0 and 1),
  trend_window_days      int not null check (trend_window_days > 0),
  constraint score_settings_weights_sum check (w_stars + w_commits + w_recency = 1)
);

insert into public.score_settings
  (id, w_stars, w_commits, w_recency, recency_half_life_days, fallback_factor, trend_window_days)
values (1, 0.30, 0.40, 0.30, 30, 0.50, 7)
on conflict (id) do nothing;

alter table public.score_settings enable row level security;
revoke all on public.score_settings from anon, authenticated;
grant select on public.score_settings to anon;

drop policy if exists score_settings_anon_read on public.score_settings;
create policy score_settings_anon_read on public.score_settings for select to anon using (true);

-- T2: ranking view. security_invoker → reads github_repos with the caller's grants and RLS,
-- so it only uses columns anon can already read (never sync_error).
create or replace view public.app_ranking with (security_invoker = true) as
with s as (
  select * from public.score_settings where id = 1
),
base as (
  select
    r.id,
    r.full_name,
    r.html_url,
    r.category,
    r.description,
    r.archived,
    coalesce(r.stars, 0)       as stars,
    coalesce(r.forks, 0)       as forks,
    coalesce(r.commits_30d, 0) as commits_30d,
    r.latest_release_tag,
    r.latest_release_at,
    r.last_commit_at,
    r.last_synced_at,
    greatest(0, extract(epoch from now() - r.latest_release_at) / 86400) as release_age_days,
    greatest(0, extract(epoch from now() - r.last_commit_at) / 86400)    as commit_age_days
  from public.github_repos r
  where r.tracked
),
mx as (
  -- Normalization maxima over tracked, non-archived repos only.
  select
    coalesce(max(ln(1 + stars)), 0)       as max_stars,
    coalesce(max(ln(1 + commits_30d)), 0) as max_commits
  from base
  where not archived
),
components as (
  select
    b.*,
    case when mx.max_stars = 0 then 0
         else least(1, ln(1 + b.stars) / mx.max_stars) end         as stars_n,
    case when mx.max_commits = 0 then 0
         else least(1, ln(1 + b.commits_30d) / mx.max_commits) end as commits_n,
    case
      when b.latest_release_at is not null
        then power(0.5, b.release_age_days / s.recency_half_life_days)
      when b.last_commit_at is not null
        then s.fallback_factor * power(0.5, b.commit_age_days / s.recency_half_life_days)
      else 0
    end as recency_n,
    case
      when b.latest_release_at is not null then 'release'
      when b.last_commit_at is not null then 'commit'
      else 'none'
    end as recency_source
  from base b cross join mx cross join s
),
scored as (
  select
    c.*,
    round((100 * (s.w_stars * c.stars_n + s.w_commits * c.commits_n
                  + s.w_recency * c.recency_n))::numeric, 1) as score
  from components c cross join s
)
select
  sc.full_name,
  sc.html_url,
  sc.category,
  sc.description,
  sc.archived,
  sc.stars,
  sc.forks,
  sc.commits_30d,
  sc.latest_release_tag,
  sc.latest_release_at,
  sc.last_commit_at,
  sc.last_synced_at,
  sc.score,
  round(sc.stars_n::numeric, 4)   as stars_n,
  round(sc.commits_n::numeric, 4) as commits_n,
  round(sc.recency_n::numeric, 4) as recency_n,
  sc.recency_source,
  case when not sc.archived then
    rank() over (partition by sc.archived
                 order by sc.score desc, sc.stars desc, sc.full_name)
  end::int as rank,
  case when not sc.archived then
    rank() over (partition by sc.archived, sc.category
                 order by sc.score desc, sc.stars desc, sc.full_name)
  end::int as category_rank,
  -- Stars gained since the oldest snapshot inside the trend window; NULL until that
  -- snapshot is at least (window - 1) days old, so one-day trends are never shown.
  case when trend.captured_at <= now() - make_interval(days => s.trend_window_days - 1)
            and trend.stars is not null
       then sc.stars - trend.stars
  end as stars_delta
from scored sc
cross join s
left join lateral (
  select snap.captured_at, snap.stars
  from public.github_repo_snapshots snap
  where snap.repo_id = sc.id
    and snap.captured_at >= now() - make_interval(days => s.trend_window_days)
  order by snap.captured_at asc
  limit 1
) trend on true;

revoke all on public.app_ranking from anon, authenticated;
grant select on public.app_ranking to anon;
