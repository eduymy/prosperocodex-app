-- SPEC001 / T7 — Access control (RF11).
-- Only service_role / postgres (workers) write. anon reads public columns only.
alter table public.documents      enable row level security;
alter table public.chunks         enable row level security;
alter table public.ingestion_runs enable row level security;

revoke all on public.documents, public.chunks, public.ingestion_runs from anon, authenticated;

-- documents: every column except raw.
grant select (id, source_kind, external_id, source_url, title, author, content, content_hash,
              published_at, last_verified_at, firmware_min, firmware_max, status,
              created_at, updated_at)
  on public.documents to anon;

grant select on public.chunks to anon;

-- ingestion_runs: every column except error (may contain internal details).
grant select (id, job, started_at, finished_at, status, items_seen, items_upserted)
  on public.ingestion_runs to anon;

drop policy if exists documents_anon_read on public.documents;
create policy documents_anon_read on public.documents for select to anon using (true);

drop policy if exists chunks_anon_read on public.chunks;
create policy chunks_anon_read on public.chunks for select to anon using (true);

drop policy if exists ingestion_runs_anon_read on public.ingestion_runs;
create policy ingestion_runs_anon_read on public.ingestion_runs for select to anon using (true);

-- Functions: firmware predicate is public; trigger functions are not callable via the API.
revoke execute on function public.set_updated_at() from anon, authenticated, public;
revoke execute on function public.chunks_sync_from_document() from anon, authenticated, public;
revoke execute on function public.documents_propagate_to_chunks() from anon, authenticated, public;
grant execute on function public.is_valid_for_firmware(numeric, numeric, numeric) to anon;
