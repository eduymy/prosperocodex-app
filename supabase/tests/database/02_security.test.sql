-- SPEC001 / T8 — Access control for the anon role (CA7).
begin;
select plan(9);

select ok((select relrowsecurity from pg_class where oid = 'public.documents'::regclass), 'RLS on documents');
select ok((select relrowsecurity from pg_class where oid = 'public.chunks'::regclass), 'RLS on chunks');
select ok((select relrowsecurity from pg_class where oid = 'public.ingestion_runs'::regclass), 'RLS on ingestion_runs');

insert into public.documents (source_kind, external_id, source_url, content_hash, published_at, last_verified_at, raw)
values ('manual', 'sec-test', 'https://example.org/sec', 'h', now(), now(), '{"secret": true}');

set local role anon;

select is(
  (select count(*)::int from public.documents where external_id = 'sec-test'),
  1, 'anon can read public document columns');
select throws_ok(
  $$select raw from public.documents$$,
  '42501', null, 'anon cannot read documents.raw');
select throws_ok(
  $$insert into public.documents (source_kind, external_id, source_url, content_hash, published_at, last_verified_at)
    values ('manual', 'anon-insert', 'https://example.org/x', 'h', now(), now())$$,
  '42501', null, 'anon cannot insert documents');
select throws_ok(
  $$update public.documents set title = 'hacked'$$,
  '42501', null, 'anon cannot update documents');
select throws_ok(
  $$insert into public.ingestion_runs (job) values ('anon')$$,
  '42501', null, 'anon cannot insert ingestion_runs');
select throws_ok(
  $$select error from public.ingestion_runs$$,
  '42501', null, 'anon cannot read ingestion_runs.error');

reset role;
select * from finish();
rollback;
