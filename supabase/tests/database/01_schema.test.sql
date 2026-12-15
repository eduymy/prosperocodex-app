-- SPEC001 / T8 — Schema, constraints and triggers (CA2, CA3, CA4, CA5).
begin;
select plan(17);

-- CA2: extension, tables, enums, function
select has_extension('vector', 'pgvector is installed');
select has_table('public', 'documents', 'documents exists');
select has_table('public', 'chunks', 'chunks exists');
select has_table('public', 'ingestion_runs', 'ingestion_runs exists');
select has_type('public', 'content_status', 'content_status enum exists');
select has_type('public', 'source_kind', 'source_kind enum exists');
select has_function('public', 'is_valid_for_firmware', array['numeric', 'numeric', 'numeric']);

-- CA3: idempotent upsert on (source_kind, external_id)
insert into public.documents (source_kind, external_id, source_url, content_hash, published_at, last_verified_at)
values ('github', 'test/repo', 'https://example.org/1', 'h1', now(), now())
on conflict (source_kind, external_id) do update set content_hash = excluded.content_hash;
insert into public.documents (source_kind, external_id, source_url, content_hash, published_at, last_verified_at)
values ('github', 'test/repo', 'https://example.org/1', 'h2', now(), now())
on conflict (source_kind, external_id) do update set content_hash = excluded.content_hash;
select is(
  (select count(*)::int from public.documents where source_kind = 'github' and external_id = 'test/repo'),
  1, 'upsert keeps a single row');
select is(
  (select content_hash from public.documents where external_id = 'test/repo'),
  'h2', 'upsert updates the existing row');

-- CA4: firmware range check
select throws_ok(
  $$insert into public.documents (source_kind, external_id, source_url, content_hash, published_at, last_verified_at, firmware_min, firmware_max)
    values ('manual', 'bad-range', 'https://example.org/2', 'h', now(), now(), 13.60, 13.00)$$,
  '23514', null, 'firmware_min > firmware_max is rejected');

-- Chunks inherit freshness metadata from their document
insert into public.documents (id, source_kind, external_id, source_url, content_hash, published_at, last_verified_at, firmware_min, firmware_max)
values ('00000000-0000-0000-0000-000000000001', 'manual', 'ranged', 'https://example.org/3', 'h',
        '2026-01-01', '2026-02-01', 13.00, 13.60);
insert into public.chunks (document_id, ordinal, content)
values ('00000000-0000-0000-0000-000000000001', 0, 'inherits');
select results_eq(
  $$select status::text, firmware_min, firmware_max, published_at from public.chunks where ordinal = 0
      and document_id = '00000000-0000-0000-0000-000000000001'$$,
  $$values ('active'::text, 13.00::numeric, 13.60::numeric, '2026-01-01'::timestamptz)$$,
  'chunk inherits status, firmware range and published_at');

-- Chunk may narrow the range, never widen it
select lives_ok(
  $$insert into public.chunks (document_id, ordinal, content, firmware_min, firmware_max)
    values ('00000000-0000-0000-0000-000000000001', 1, 'narrower', 13.50, 13.60)$$,
  'narrower chunk range is accepted');
select throws_ok(
  $$insert into public.chunks (document_id, ordinal, content, firmware_min, firmware_max)
    values ('00000000-0000-0000-0000-000000000001', 2, 'wider', 12.00, 13.60)$$,
  '23514', null, 'chunk range outside the document range is rejected');
select throws_ok(
  $$insert into public.chunks (document_id, ordinal, content, firmware_min, firmware_max)
    values ('00000000-0000-0000-0000-000000000001', 3, 'open-ended', 13.00, null)$$,
  '23514', null, 'open-ended chunk range in a bounded document is rejected');

-- CA5: document changes propagate to chunks
update public.documents set status = 'deprecated', last_verified_at = '2026-03-01'
 where id = '00000000-0000-0000-0000-000000000001';
select is(
  (select count(*)::int from public.chunks
    where document_id = '00000000-0000-0000-0000-000000000001'
      and status = 'deprecated' and last_verified_at = '2026-03-01'),
  2, 'status and last_verified_at propagate to every chunk');

update public.documents set firmware_min = 14.00, firmware_max = null, status = 'warning'
 where id = '00000000-0000-0000-0000-000000000001';
select is(
  (select count(*)::int from public.chunks
    where document_id = '00000000-0000-0000-0000-000000000001'
      and firmware_min = 14.00 and firmware_max is null and status = 'warning'),
  2, 'range change resets chunk ranges, together with status');

select is(
  (select count(*)::int from public.documents d
     join public.chunks c on c.document_id = d.id
    where d.id = '00000000-0000-0000-0000-000000000001' and c.status::text = d.status::text),
  2, 'chunks stay consistent with the document');

select * from finish();
rollback;
