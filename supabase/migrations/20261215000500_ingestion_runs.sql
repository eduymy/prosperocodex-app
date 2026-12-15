-- SPEC001 / T6 — Worker execution log (RF7).
create table if not exists public.ingestion_runs (
  id              uuid primary key default gen_random_uuid(),
  job             text not null,
  started_at      timestamptz not null default now(),
  finished_at     timestamptz,
  status          text not null default 'running'
                  check (status in ('running', 'success', 'error')),
  items_seen      int not null default 0,
  items_upserted  int not null default 0,
  error           text
);

create index if not exists ingestion_runs_job_started_idx on public.ingestion_runs (job, started_at desc);
create index if not exists ingestion_runs_started_idx on public.ingestion_runs (started_at desc);
