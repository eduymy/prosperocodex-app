-- SPEC002 / T1 — GitHub ingestion: tracked repos, metric snapshots, discovery candidates.

create table if not exists public.github_repos (
  id                 uuid primary key default gen_random_uuid(),
  full_name          text not null,
  category           text not null
                     check (category in ('hen', 'exploit', 'payload', 'game-manager',
                                         'emulator', 'themes', 'network', 'tools')),
  description        text,
  html_url           text,
  license            text,
  topics             text[] not null default '{}',
  stars              int,
  forks              int,
  open_issues        int,
  archived           boolean not null default false,
  pushed_at          timestamptz,
  last_commit_at     timestamptz,
  commits_30d        int,
  releases_count     int,
  latest_release_tag text,
  latest_release_at  timestamptz,
  tracked            boolean not null default true,
  last_synced_at     timestamptz,
  sync_error         text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create unique index if not exists github_repos_full_name_key on public.github_repos (lower(full_name));

drop trigger if exists github_repos_set_updated_at on public.github_repos;
create trigger github_repos_set_updated_at
  before update on public.github_repos
  for each row execute function public.set_updated_at();

create table if not exists public.github_repo_snapshots (
  id                uuid primary key default gen_random_uuid(),
  repo_id           uuid not null references public.github_repos (id) on delete cascade,
  captured_at       timestamptz not null default now(),
  stars             int,
  forks             int,
  commits_30d       int,
  releases_count    int,
  latest_release_at timestamptz
);

create index if not exists github_repo_snapshots_repo_captured_idx
  on public.github_repo_snapshots (repo_id, captured_at desc);

create table if not exists public.github_candidates (
  id            uuid primary key default gen_random_uuid(),
  full_name     text not null,
  description   text,
  html_url      text,
  stars         int,
  pushed_at     timestamptz,
  topics        text[] not null default '{}',
  matched_by    text[] not null default '{}',
  sensitive     boolean not null default false,
  state         text not null default 'pending' check (state in ('pending', 'approved', 'ignored')),
  first_seen_at timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);

create unique index if not exists github_candidates_full_name_key on public.github_candidates (lower(full_name));

-- Who set a document's firmware range; heuristics never overwrite manual or llm.
alter table public.documents
  add column if not exists firmware_source text
  check (firmware_source in ('heuristic', 'manual', 'llm'));

-- Access control (same pattern as 20261215000600_security.sql).
alter table public.github_repos          enable row level security;
alter table public.github_repo_snapshots enable row level security;
alter table public.github_candidates     enable row level security;

revoke all on public.github_repos, public.github_repo_snapshots, public.github_candidates
  from anon, authenticated;

grant select (id, full_name, category, description, html_url, license, topics, stars, forks,
              open_issues, archived, pushed_at, last_commit_at, commits_30d, releases_count,
              latest_release_tag, latest_release_at, tracked, last_synced_at, created_at, updated_at)
  on public.github_repos to anon;
grant select on public.github_repo_snapshots to anon;
grant select (firmware_source) on public.documents to anon;

drop policy if exists github_repos_anon_read on public.github_repos;
create policy github_repos_anon_read on public.github_repos for select to anon using (true);

drop policy if exists github_repo_snapshots_anon_read on public.github_repo_snapshots;
create policy github_repo_snapshots_anon_read on public.github_repo_snapshots for select to anon using (true);
-- github_candidates: no policy and no grants for anon (review queue is private).
