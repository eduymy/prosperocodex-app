-- SPEC007 / T1–T3 — search index schema, search_settings RLS and audit, search_chunks and the
-- firmware_signals view without LLM ranges (CA5 SQL, CA6, CA7, CA8, CA11 SQL).
begin;
select plan(51);

-- Fixture (rolled back) ----------------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'user@test.local');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-00000000000a');

delete from public.chunks;
delete from public.admin_audit;
update public.embedding_index set model = 'test-model-a', dimension = 768;
update public.search_settings
   set w_text = 0.5, w_vector = 0.5, rrf_k = 60, decay_half_life_days = 180, decay_floor = 0.3,
       stale_warning_days = 180, max_chunks_per_doc = 2, chunk_max_tokens = 400,
       chunk_overlap_tokens = 60, index_max_calls_per_run = 50, llm_firmware_max_calls_per_run = 20;

insert into public.documents
  (id, source_kind, external_id, source_url, title, content_hash, published_at, last_verified_at,
   firmware_min, firmware_max, status)
values
  ('90000000-0000-0000-0000-000000000001', 'github', 'sr-test/d1', 'https://example.org/d1', 'Doc1',
   'h', now() - interval '10 days', now(), 4.00, 10.01, 'active'),
  ('90000000-0000-0000-0000-000000000002', 'github', 'sr-test/d2', 'https://example.org/d2', 'Doc2',
   'h', now() - interval '10 days', now(), null, null, 'active'),
  ('90000000-0000-0000-0000-000000000003', 'github', 'sr-test/d3', 'https://example.org/d3', 'Doc3',
   'h', now() - interval '10 days', now(), 12.00, 13.00, 'active'),
  ('90000000-0000-0000-0000-000000000004', 'github', 'sr-test/d4', 'https://example.org/d4', 'Doc4',
   'h', now() - interval '10 days', now(), null, null, 'deprecated'),
  ('90000000-0000-0000-0000-000000000005', 'github', 'sr-test/d5', 'https://example.org/d5', 'Doc5',
   'h', now() - interval '800 days', now(), null, null, 'active'),
  ('90000000-0000-0000-0000-000000000006', 'github', 'sr-test/d6', 'https://example.org/d6', 'Doc6',
   'h', now() - interval '10 days', now(), null, null, 'active'),
  ('90000000-0000-0000-0000-000000000007', 'github', 'sr-test/d7', 'https://example.org/d7', 'Doc7',
   'h', now() - interval '10 days', now(), null, null, 'active'),
  ('90000000-0000-0000-0000-000000000008', 'github', 'sr-test/d8', 'https://example.org/d8', 'Doc8',
   'h', now() - interval '10 days', now(), null, null, 'active');

insert into public.chunks (document_id, ordinal, content) values
  ('90000000-0000-0000-0000-000000000001', 0, 'zqalpha zqbeta payload notes'),
  ('90000000-0000-0000-0000-000000000002', 0, 'zqalpha generic notes zqgamma'),
  ('90000000-0000-0000-0000-000000000003', 0, 'zqalpha zqbeta other notes'),
  ('90000000-0000-0000-0000-000000000004', 0, 'zqalpha deprecated notes'),
  ('90000000-0000-0000-0000-000000000005', 0, 'zqalpha old notes zqgamma'),
  ('90000000-0000-0000-0000-000000000006', 0, 'zqalpha first'),
  ('90000000-0000-0000-0000-000000000006', 1, 'zqalpha second'),
  ('90000000-0000-0000-0000-000000000006', 2, 'zqalpha third');
insert into public.chunks (document_id, ordinal, content, embedding, embedding_model) values
  ('90000000-0000-0000-0000-000000000007', 0, 'zqvec content',
   (array[1::real] || array_fill(0::real, array[767]))::extensions.vector, 'test-model-a'),
  ('90000000-0000-0000-0000-000000000008', 0, 'nothing relevant',
   (array[1::real] || array_fill(0::real, array[767]))::extensions.vector, 'test-model-b');

-- T1: schema and CHECKs --------------------------------------------------------------------------
select has_column('public', 'documents', 'chunked_hash', 'documents.chunked_hash exists');
select has_column('public', 'documents', 'llm_checked_hash', 'documents.llm_checked_hash exists');
select has_column('public', 'chunks', 'embedding_model', 'chunks.embedding_model exists');
select has_index('public', 'chunks', 'chunks_fts_idx', 'GIN index on chunks.fts');
select has_index('public', 'chunks', 'chunks_embedding_hnsw_idx', 'HNSW index on chunks.embedding');
select throws_ok($$insert into public.search_settings (id) values (2)$$, '23514', null,
  'search_settings is a single-row table');
select throws_ok($$update public.search_settings set w_text = 0.7, w_vector = 0.4$$, '23514', null,
  'weights that do not sum to 1 are rejected');
select throws_ok($$update public.search_settings set chunk_overlap_tokens = 400$$, '23514', null,
  'overlap must be smaller than the chunk size');
select throws_ok($$update public.search_settings set rrf_k = 0$$, '23514', null, 'rrf_k must be positive');
select throws_ok($$update public.search_settings set decay_floor = 1.5$$, '23514', null,
  'decay_floor must be between 0 and 1');

-- T2: search_chunks (CA6, CA7), as the worker role, text only ---------------------------------------
create temp table r_all as select * from public.search_chunks('zqalpha', null, null, 50);
select is((select count(*)::int from r_all), 6, 'text-only search returns the 6 non-deprecated candidates');
select is((select count(*)::int from r_all where title = 'Doc4'), 0, 'deprecated documents are excluded');
select is((select count(*)::int from r_all where title = 'Doc6'), 2, 'at most max_chunks_per_doc per document');
select is((select count(*)::int from r_all where title = 'Doc3'), 1, 'without firmware every range is a candidate');
select ok((select bool_and(firmware_match) from r_all), 'without firmware, firmware_match is true');
select ok((select bool_and(vector_rank is null) from r_all), 'text-only: no vector rank (CA7)');

create temp table r_fw as select * from public.search_chunks('zqalpha', null, 5.00, 50);
select is((select count(*)::int from r_fw where title = 'Doc3'), 0, 'firmware filter drops chunks outside the range');
select is((select count(*)::int from r_fw where title = 'Doc1'), 1, 'firmware filter keeps chunks whose range contains it');
select is((select count(*)::int from r_fw where title = 'Doc2'), 1, 'NULL/NULL chunks always pass the firmware filter');
select ok((select bool_and(firmware_match) from r_fw), 'filtered results have firmware_match = true');

create temp table r_beta5 as select * from public.search_chunks('zqbeta', null, 5.00, 50);
select is((select count(*)::int from r_beta5), 1, 'the firmware filter runs before scoring');
create temp table r_beta11 as select * from public.search_chunks('zqbeta', null, 11.00, 50);
select is((select count(*)::int from r_beta11), 2, 'with no valid chunk, the best of other firmwares come back');
select ok((select bool_and(not firmware_match) from r_beta11), 'fallback results have firmware_match = false');

-- Decay: same relevance, the recent chunk goes first.
create temp table r_gamma as select * from public.search_chunks('zqgamma', null, null, 50);
select is((select title from r_gamma order by score desc limit 1), 'Doc2', 'the decay puts the recent chunk first');
select is((select decay from r_gamma where title = 'Doc5')::numeric, 0.3, 'the decay never goes below decay_floor');
select ok((select decay from r_gamma where title = 'Doc2') > 0.9, 'a 10 day old chunk has almost no penalty');

-- Hybrid: text and vector rankings fused with RRF.
create temp table r_hyb as
  select * from public.search_chunks('zqvec', (array[1::real] || array_fill(0::real, array[767]))::extensions.vector, null, 50);
select is((select text_rank from r_hyb), 1, 'hybrid: text rank');
select is((select vector_rank from r_hyb), 1, 'hybrid: vector rank');
select ok((select abs(score - (0.5 / 61 + 0.5 / 61) * decay) < 1e-9 from r_hyb), 'hybrid: RRF score times decay');

-- Vector-only (empty text) ignores vectors of another model (CA5).
create temp table r_vec_a as
  select * from public.search_chunks('', (array[1::real] || array_fill(0::real, array[767]))::extensions.vector, null, 50);
select is((select title from r_vec_a), 'Doc7', 'only vectors of the current model are searched');
select is((select count(*)::int from r_vec_a), 1, 'vectors of another model are ignored');
update public.embedding_index set model = 'test-model-b';
create temp table r_vec_b as
  select * from public.search_chunks('', (array[1::real] || array_fill(0::real, array[767]))::extensions.vector, null, 50);
select is((select title from r_vec_b), 'Doc8', 'changing embedding_index.model switches which vectors are used');
select is((select count(*)::int from r_vec_b), 1, 'the vectors of the previous model are ignored');
update public.embedding_index set model = 'test-model-a';

select is((select count(*)::int from public.search_chunks('zqalpha', null, null, 0)), 1, 'result_limit is clamped to at least 1');
select is((select count(*)::int from public.search_chunks('zqalpha', null, null, 2)), 2, 'result_limit limits the rows');
select is((select count(*)::int from public.search_chunks(null, null, null, 10)), 0, 'no text and no vector: no results');

-- Permissions (CA8) -----------------------------------------------------------------------------
set local role anon;
select is((select count(*)::int from public.search_chunks('zqalpha', null, null, 50)), 6, 'anon can run search_chunks');
select is((select count(*)::int from public.search_settings), 1, 'anon reads search_settings');
select is((select count(*)::int from public.embedding_index), 1, 'anon reads embedding_index');
select throws_ok($$update public.search_settings set rrf_k = 10$$, '42501', null, 'anon cannot edit search_settings');
select throws_ok($$update public.embedding_index set model = 'x'$$, '42501', null, 'anon cannot edit embedding_index');
select throws_ok($$select chunked_hash from public.documents$$, '42501', null, 'anon cannot read chunked_hash');
reset role;

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from public.search_chunks('zqalpha', null, null, 50)), 6, 'authenticated can run search_chunks');
update public.search_settings set rrf_k = 99;
reset role;
select is((select rrf_k from public.search_settings), 60, 'a regular user cannot edit search_settings (RLS)');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
update public.search_settings set rrf_k = 61;
select throws_ok($$update public.embedding_index set model = 'x'$$, '42501', null, 'the admin cannot edit embedding_index');
select throws_ok($$update public.search_settings set w_text = 0.9, w_vector = 0.9$$, '23514', null,
  'the admin cannot break the weights check');
reset role;
select is((select rrf_k from public.search_settings), 61, 'the admin edits search_settings');
select is(
  (select count(*)::int from public.admin_audit
    where table_name = 'search_settings' and before ->> 'rrf_k' = '60' and after ->> 'rrf_k' = '61'
      and user_id = '00000000-0000-0000-0000-00000000000a'),
  1, 'the change is audited');
set local request.jwt.claims = '';

-- T3: firmware_signals ignores LLM ranges (D8) -------------------------------------------------
insert into public.github_repos (full_name, category, tracked) values ('sg-test/Tracked', 'payload', true)
on conflict do nothing;
update public.github_repos set tracked = true where full_name = 'sg-test/Tracked';
insert into public.firmware_compat
  (id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at)
values ('sg-a', 'Payload SG', 'payload', 'sg-test/Tracked', 1.00, 13.60, 'works',
        'https://example.org/sg', current_date - 10);
insert into public.documents
  (source_kind, external_id, source_url, title, content_hash, published_at, last_verified_at,
   firmware_min, firmware_max, firmware_source)
values
  ('github', 'sg-test/tracked:release:1', 'https://example.org/sg1', 'v1', 'h', now() - interval '2 days', now(), 1.00, 14.00, 'heuristic'),
  ('github', 'sg-test/tracked:release:2', 'https://example.org/sg2', 'v2', 'h', now() - interval '1 day', now(), 1.00, 14.00, 'llm');
select is((select count(*)::int from public.firmware_signals where entry_id = 'sg-a'), 1,
  'the LLM-estimated release raises no signal');
update public.documents set firmware_source = null where external_id = 'sg-test/tracked:release:2';
select is((select count(*)::int from public.firmware_signals where entry_id = 'sg-a'), 2,
  'a release without firmware_source still raises a signal');
update public.documents set firmware_source = 'llm' where external_id = 'sg-test/tracked:release:2';
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local role authenticated;
select is((select count(*)::int from public.firmware_signals where entry_id = 'sg-a'), 1,
  'the panel (authenticated) reads the view');
reset role;
set local request.jwt.claims = '';

select * from finish();
rollback;
