-- SPEC015 / T1 — search_chunks_filtered: filters applied before scoring (CA2), and the old
-- 4-argument search_chunks keeps working.
begin;
select plan(46);

update public.embedding_index set model = 'test-model-a', dimension = 768;
update public.search_settings
   set w_text = 0.5, w_vector = 0.5, rrf_k = 60, decay_half_life_days = 180, decay_floor = 0.3,
       max_chunks_per_doc = 2, transcripts_enabled = true;
delete from public.chunks;

-- Fixture (rolled back). Small documents all contain 'zqsf' once; the 55 bulk releases contain it
-- four times, so they fill the 50 text candidates and 50 vector candidates of an unfiltered search.
insert into public.documents
  (id, source_kind, external_id, source_url, title, content_hash, published_at, last_verified_at,
   firmware_min, firmware_max, status, raw)
values
  ('92000000-0000-0000-0000-000000000001', 'github', 'sf-test/alpha:readme', 'https://example.org/a',
   'SfReadme', 'h', now() - interval '3 days', now(), null, null, 'active', '{}'),
  ('92000000-0000-0000-0000-000000000002', 'github', 'sf-test/alpha:release:1', 'https://example.org/b',
   'SfRelease', 'h', now() - interval '3 days', now(), null, null, 'active', '{}'),
  ('92000000-0000-0000-0000-000000000003', 'github', 'sf-test/Beta_x:release:2', 'https://example.org/c',
   'SfBeta', 'h', now() - interval '40 days', now(), null, null, 'warning', '{}'),
  ('92000000-0000-0000-0000-000000000004', 'youtube', 'sfvid1', 'https://www.youtube.com/watch?v=sfvid1',
   'SfVideo1', 'h', now() - interval '3 days', now(), null, null, 'active', '{"channelId":"UC-sf-1"}'),
  ('92000000-0000-0000-0000-000000000005', 'youtube_transcript', 'sfvid1', 'https://www.youtube.com/watch?v=sfvid1',
   'SfTranscript1', 'h', now() - interval '3 days', now(), null, null, 'active', '{"channelId":"UC-sf-1"}'),
  ('92000000-0000-0000-0000-000000000006', 'youtube', 'sfvid2', 'https://www.youtube.com/watch?v=sfvid2',
   'SfVideo2', 'h', now() - interval '3 days', now(), null, null, 'active', '{"channelId":"UC-sf-2"}'),
  ('92000000-0000-0000-0000-000000000007', 'manual', 'sf-manual', 'https://example.org/m',
   'SfManual', 'h', now() - interval '3 days', now(), null, null, 'active', '{}'),
  ('92000000-0000-0000-0000-000000000008', 'github', 'sf-test/alpha:release:0', 'https://example.org/d',
   'SfDeprecated', 'h', now() - interval '3 days', now(), null, null, 'deprecated', '{}'),
  ('92000000-0000-0000-0000-000000000009', 'github', 'sf-test/alphabet:readme', 'https://example.org/e',
   'SfAlphabet', 'h', now() - interval '3 days', now(), null, null, 'active', '{}'),
  ('92000000-0000-0000-0000-00000000000a', 'github', 'sf-test/betaxx:readme', 'https://example.org/f',
   'SfBetaxx', 'h', now() - interval '3 days', now(), null, null, 'active', '{}');
insert into public.documents
  (id, source_kind, external_id, source_url, title, content_hash, published_at, last_verified_at,
   firmware_min, firmware_max, status, raw)
select ('93000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 'github',
       'sf-bulk/r:release:' || g, 'https://example.org/bulk' || g, 'SfBulk' || g, 'h',
       now() - interval '3 days', now(), null, null, 'active', '{}'
  from generate_series(1, 55) g;

insert into public.chunks (document_id, ordinal, content) values
  ('92000000-0000-0000-0000-000000000001', 0, 'zqsf readme words'),
  ('92000000-0000-0000-0000-000000000002', 0, 'zqsf release words'),
  ('92000000-0000-0000-0000-000000000003', 0, 'zqsf beta words'),
  ('92000000-0000-0000-0000-000000000004', 0, 'zqsf video one words'),
  ('92000000-0000-0000-0000-000000000005', 0, 'zqsf transcript words'),
  ('92000000-0000-0000-0000-000000000006', 0, 'zqsf video two words'),
  ('92000000-0000-0000-0000-000000000008', 0, 'zqsf deprecated words'),
  ('92000000-0000-0000-0000-000000000009', 0, 'zqsf alphabet words'),
  ('92000000-0000-0000-0000-00000000000a', 0, 'zqsf betaxx words');
-- The manual document only has a vector (and text), the bulk ones have the query vector itself.
insert into public.chunks (document_id, ordinal, content, embedding, embedding_model) values
  ('92000000-0000-0000-0000-000000000007', 0, 'zqsf manual words',
   (array[1::real, 1::real] || array_fill(0::real, array[766]))::extensions.vector, 'test-model-a');
insert into public.chunks (document_id, ordinal, content, embedding, embedding_model)
select ('93000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 0, 'zqsf zqsf zqsf zqsf bulk',
       (array[1::real] || array_fill(0::real, array[767]))::extensions.vector, 'test-model-a'
  from generate_series(1, 55) g;

-- Without filters the bulk releases take all the 50 slots (the premise of CA2) -------------------------
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50)), 50,
  'unfiltered: 50 results');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50)
            where title = 'SfVideo1'), 0, 'unfiltered: the video is below the 50 text candidates');

-- source_kinds -----------------------------------------------------------------------------------------
select is((select string_agg(title, ',' order by title)
             from public.search_chunks_filtered('zqsf', null, null, 50, array['video'])),
  'SfVideo1,SfVideo2', 'video: strict filter finds matches outside the unfiltered top 50 (CA2)');
select is((select string_agg(title, ',' order by title)
             from public.search_chunks_filtered('zqsf', null, null, 50, array['readme'])),
  'SfAlphabet,SfBetaxx,SfReadme', 'readme: github documents ending in :readme');
select is((select string_agg(title, ',' order by title)
             from public.search_chunks_filtered('zqsf', null, null, 50, array['release'], null, null, 'sf-test/alpha')),
  'SfRelease', 'release: only :release: documents (the readme and the deprecated one are out)');
select is((select string_agg(title, ',' order by title)
             from public.search_chunks_filtered('zqsf', null, null, 50, array['transcripcion'])),
  'SfTranscript1', 'transcripcion: youtube_transcript');
select is((select string_agg(title, ',' order by title)
             from public.search_chunks_filtered('zqsf', null, null, 50, array['manual'])),
  'SfManual', 'manual: manual documents');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, array['catalogo'])), 0,
  'catalogo: no documents of that kind are indexed');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, array['nope'])), 0,
  'an unknown kind matches nothing');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, array['video', 'transcripcion'])), 3,
  'several kinds are OR-ed');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, '{}')), 50,
  'an empty array means no filter');
update public.search_settings set transcripts_enabled = false;
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, array['transcripcion'])), 0,
  'transcripts_enabled = false still hides transcripts');
update public.search_settings set transcripts_enabled = true;

-- published_after --------------------------------------------------------------------------------------
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, null, now() - interval '30 days', null, 'sf-test/beta_x')), 0,
  'published_after excludes older chunks');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, null, now() - interval '60 days', null, 'sf-test/beta_x')), 1,
  'published_after keeps newer ones');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, array['video'], now() - interval '1 day')), 0,
  'published_after combines with source_kinds');

-- statuses ---------------------------------------------------------------------------------------------
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, null, null, null, 'sf-test/beta_x')), 1,
  'default statuses include warning');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, null, null, array['active']::public.content_status[], 'sf-test/beta_x')), 0,
  'statuses = active hides warning');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, null, null, array['warning']::public.content_status[])), 1,
  'statuses = warning keeps only warning');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, null, null, array['deprecated']::public.content_status[])), 0,
  'deprecated is never returned, even when requested');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, null, null,
            array['active', 'warning', 'deprecated']::public.content_status[], 'sf-test/alpha')
            where title = 'SfDeprecated'), 0, 'deprecated is dropped from a list that includes it');

-- repo -------------------------------------------------------------------------------------------------
select is((select string_agg(title, ',' order by title)
             from public.search_chunks_filtered('zqsf', null, null, 50, null, null, null, 'sf-test/alpha')),
  'SfReadme,SfRelease', 'repo: README and releases of that repo, not of sf-test/alphabet');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, null, null, null, 'SF-Test/ALPHA')), 2,
  'repo is case-insensitive');
select is((select string_agg(title, ',' order by title)
             from public.search_chunks_filtered('zqsf', null, null, 50, null, null, null, 'sf-test/beta_x')),
  'SfBeta', 'repo: _ is literal, not a LIKE wildcard (betaxx is not beta_x)');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, null, null, null, 'sf-test/%')), 0,
  'repo: % is literal');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, null, null, null, 'sf-bulk/r')), 50,
  'repo: a strict repo filter fills the result with that repo only');

-- channel ----------------------------------------------------------------------------------------------
select is((select string_agg(title, ',' order by title)
             from public.search_chunks_filtered('zqsf', null, null, 50, null, null, null, null, 'UC-sf-1')),
  'SfTranscript1,SfVideo1', 'channel: videos and transcripts of that channel');
select is((select string_agg(title, ',' order by title)
             from public.search_chunks_filtered('zqsf', null, null, 50, null, null, null, null, 'UC-sf-2')),
  'SfVideo2', 'channel: another channel');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, null, null, null, null, 'UC-none')), 0,
  'channel: unknown channel returns nothing');

-- vector branch ----------------------------------------------------------------------------------------
create temp table qv as select (array[1::real] || array_fill(0::real, array[767]))::extensions.vector as v;
select is((select count(*)::int from public.search_chunks_filtered('', (select v from qv), null, 50)), 50,
  'vector, unfiltered: the bulk vectors fill the 50 candidates');
select is((select count(*)::int from public.search_chunks_filtered('', (select v from qv), null, 50)
            where title = 'SfManual'), 0, 'vector, unfiltered: the manual document is outside the candidates');
select is((select string_agg(title, ',') from public.search_chunks_filtered('', (select v from qv), null, 50, array['manual'])),
  'SfManual', 'vector, filtered by kind: found (CA2)');

-- firmware still applies before scoring, together with the filters ---------------------------------------
update public.documents set firmware_min = 12.00, firmware_max = 13.00
 where id = '92000000-0000-0000-0000-000000000001';
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, 5.00, 50, null, null, null, 'sf-test/alpha')
            where firmware_match), 1, 'firmware filter + repo filter: only the release valid for 5.00');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, 12.50, 50, null, null, null, 'sf-test/alpha')
            where firmware_match), 2, 'firmware filter keeps the readme valid for 12.50');

-- Old signature ----------------------------------------------------------------------------------------
select is((select count(*)::int from public.search_chunks('zqsf', null, null, 50)), 50,
  'search_chunks (4 args) still works');
select is((select count(*)::int from public.search_chunks(query_text => 'zqsf', query_embedding => null,
            firmware => null, result_limit => 50)), 50, 'search_chunks with 4 named arguments is not ambiguous');
select is((select count(*)::int from public.search_chunks('zqsf', null, null)), 10,
  'search_chunks keeps the default result_limit');
select is((select array_agg(chunk_id order by score desc, chunk_id) from public.search_chunks('zqsf', null, null, 50)),
  (select array_agg(chunk_id order by score desc, chunk_id) from public.search_chunks_filtered('zqsf', null, null, 50)),
  'search_chunks equals the unfiltered new function');

-- channel_id in the output (T1b) -----------------------------------------------------------------------
select is((select string_agg(title || '=' || coalesce(channel_id, 'null'), ',' order by title)
             from public.search_chunks_filtered('zqsf', null, null, 50, array['video', 'transcripcion'])),
  'SfTranscript1=UC-sf-1,SfVideo1=UC-sf-1,SfVideo2=UC-sf-2', 'channel_id: videos and transcripts carry their channel');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, array['readme', 'release', 'manual'])
            where channel_id is not null), 0, 'channel_id is NULL for github and manual');
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, array['manual'])
            where channel_id is null), 1, 'channel_id is NULL for manual (row present)');
select is((select pg_get_function_result('public.search_chunks(text, extensions.vector, numeric, int)'::regprocedure)),
  'TABLE(chunk_id uuid, document_id uuid, content text, title text, source_url text, source_kind source_kind, published_at timestamp with time zone, last_verified_at timestamp with time zone, firmware_min numeric, firmware_max numeric, firmware_source text, status content_status, firmware_match boolean, score double precision, text_rank integer, vector_rank integer, decay double precision, start_seconds integer)',
  'search_chunks keeps its exact output (no channel_id)');
select is((select pg_get_function_result('public.search_chunks_filtered(text, extensions.vector, numeric, int, text[], timestamptz, public.content_status[], text, text)'::regprocedure)
             like '%start_seconds integer, channel_id text)'), true, 'search_chunks_filtered ends with channel_id');
select is((select count(*)::int from public.search_chunks('zqsf', null, null, 50)), 50, 'search_chunks still returns rows after the change');

-- Permissions ------------------------------------------------------------------------------------------
set local role anon;
select is((select count(*)::int from public.search_chunks_filtered('zqsf', null, null, 50, null, null, null, null, 'UC-sf-1')), 2,
  'anon can filter by channel (definer helper)');
select is((select string_agg(distinct channel_id, ',') from public.search_chunks_filtered('zqsf', null, null, 50, array['video'])),
  'UC-sf-1,UC-sf-2', 'anon sees channel_id through the definer helper');
select throws_ok($$select raw from public.documents limit 1$$, '42501', null, 'anon still cannot read documents.raw');
reset role;

select * from finish();
rollback;
