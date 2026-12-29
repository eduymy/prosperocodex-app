-- SPEC009 / T2, T3b (CA11, CA13) — search_sources: word search without AI. search_chunks_filtered is untouched.
begin;
select plan(75);

update public.search_settings
   set decay_half_life_days = 180, decay_floor = 0.3, max_chunks_per_doc = 2, transcripts_enabled = true,
       title_weight = 2, firmware_term_weight = 0.4, coverage_weight = 0.5, max_chunks_per_source = 3,
       min_relevance_ratio = 0.15, source_relevance_ratio = 0.5, name_similarity = 0.5,
       max_query_terms = 16;
delete from public.documents;

-- Fixture (rolled back): one chunk per document unless said otherwise. Words starting with "zq" are
-- made up; 30 filler chunks with "zqcommon" make it a common word.
create function pg_temp.doc(
  n int, kind public.source_kind, ext text, url text, ttl text, body text,
  age int default 3, fmin numeric default null, fmax numeric default null,
  st public.content_status default 'active', channel text default null
) returns void language sql as $$
  insert into public.documents (id, source_kind, external_id, source_url, title, content_hash,
    published_at, last_verified_at, firmware_min, firmware_max, status, raw)
  values (('a9000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, kind, ext, url, ttl, 'h',
    now() - make_interval(days => age), now(), fmin, fmax, st, jsonb_build_object('channelId', channel));
  insert into public.chunks (document_id, ordinal, content)
  values (('a9000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 0, body);
$$;
-- Titles of the results, best first.
create function pg_temp.titles(q text, fw numeric default null) returns text language sql as $$
  select coalesce(string_agg(title, ',' order by score desc, title), '')
    from public.search_sources(q, fw, 50);
$$;

select pg_temp.doc(100 + g, 'manual', 'ss/filler' || g, 'https://example.org/filler' || g,
                   'Filler' || g, 'zqcommon filler words')
  from generate_series(1, 30) g;

select pg_temp.doc(1, 'manual', 'ss/stop', 'https://example.org/1', 'Stop', 'zqalpha como para el');
select pg_temp.doc(2, 'manual', 'ss/rare', 'https://example.org/2', 'Rare', 'zqcommon zqrare');
select pg_temp.doc(3, 'manual', 'ss/both', 'https://example.org/3', 'Both', 'zqcommon zqrare zqother');
select pg_temp.doc(4, 'manual', 'ss/inst', 'https://example.org/4', 'Inst', 'zqbeta installation steps');
select pg_temp.doc(5, 'manual', 'ss/instes', 'https://example.org/5', 'InstEs', 'zqgamma instalación paso');
select pg_temp.doc(6, 'manual', 'ss/saves', 'https://example.org/6', 'Saves', 'zqdelta export your saves');
select pg_temp.doc(7, 'manual', 'ss/copia', 'https://example.org/7', 'Copia', 'zqeps copia de seguridad');
select pg_temp.doc(8, 'manual', 'ss/offline', 'https://example.org/8', 'Offline', 'zqzeta works offline');
select pg_temp.doc(9, 'manual', 'ss/accent', 'https://example.org/9', 'Accent', 'la zqactualización');
select pg_temp.doc(10, 'manual', 'ss/name', 'https://example.org/10', 'Name',
                   'get ps5-zqpayload-manager and zq_tool here');
select pg_temp.doc(11, 'manual', 'ss/version', 'https://example.org/11', 'Version', 'zqeta for v9.00 and 14.42');
select pg_temp.doc(12, 'manual', 'ss/typo', 'https://example.org/12', 'zqkstuff', 'zqkstuff payload');
select pg_temp.doc(13, 'manual', 'ss/body', 'https://example.org/13', 'Plain', 'zqtheta in the text');
select pg_temp.doc(14, 'manual', 'ss/title', 'https://example.org/14', 'zqtheta guide', 'zqtheta in the text');
select pg_temp.doc(15, 'github', 'ss/zqproject:readme', 'https://github.com/ss/zqproject', 'ss/zqproject — README',
                   'ss/zqproject readme');
select pg_temp.doc(34, 'manual', 'ss/mention', 'https://example.org/34', 'Mention', 'see zqproject');
select pg_temp.doc(16, 'manual', 'ss/new', 'https://example.org/16', 'New', 'zqkappa words', 1);
select pg_temp.doc(17, 'manual', 'ss/old', 'https://example.org/17', 'Old', 'zqkappa words', 900);
select pg_temp.doc(18, 'manual', 'ss/fw9', 'https://example.org/18', 'Fw9', 'zqlambda words', 3, null, 9.60);
select pg_temp.doc(19, 'manual', 'ss/fw14', 'https://example.org/19', 'Fw14', 'zqlambda words', 3, 14.00, 14.42);
-- Six releases and the readme of a repository, a video with its transcript and a deprecated release.
select pg_temp.doc(20 + g, 'github', 'ss/multi:release:' || g,
                   'https://github.com/ss/multi/releases/tag/v' || g, 'Rel' || g, 'zqmu release notes', 10 - g)
  from generate_series(1, 6) g;
select pg_temp.doc(30, 'github', 'ss/multi:readme', 'https://github.com/ss/multi', 'MultiReadme', 'zqmu readme');
select pg_temp.doc(31, 'youtube', 'ssvid', 'https://www.youtube.com/watch?v=ssvid', 'Video', 'zqmu video',
                   3, null, null, 'warning', 'UC-ss-1');
select pg_temp.doc(32, 'youtube_transcript', 'ssvid', 'https://www.youtube.com/watch?v=ssvid', 'Transcript',
                   'zqmu spoken', 3, null, null, 'active', 'UC-ss-1');
select pg_temp.doc(33, 'github', 'ss/multi:release:0', 'https://github.com/ss/multi/releases/tag/v0',
                   'Gone', 'zqmu release notes', 3, null, null, 'deprecated');

-- Same contract as search_chunks_filtered plus corrected_query; permissions ----------------------------
select is(
  pg_get_function_result('public.search_sources(text,numeric,int,text[],timestamptz,public.content_status[],text,text)'::regprocedure),
  regexp_replace(pg_get_function_result('public.search_chunks_filtered(text,extensions.vector,numeric,int,text[],timestamptz,public.content_status[],text,text)'::regprocedure),
                 '\)$', ', corrected_query text)'),
  'same columns as search_chunks_filtered, plus corrected_query at the end');
select ok(has_function_privilege('anon', 'public.search_sources(text,numeric,int,text[],timestamptz,public.content_status[],text,text)', 'execute'),
  'anon can execute');
select ok(has_function_privilege('authenticated', 'public.search_sources(text,numeric,int,text[],timestamptz,public.content_status[],text,text)', 'execute'),
  'authenticated can execute');
select is((select prosecdef from pg_proc where oid = 'public.search_sources(text,numeric,int,text[],timestamptz,public.content_status[],text,text)'::regprocedure),
  false, 'security invoker');
select ok((select proconfig @> array['search_path=""', 'plan_cache_mode=force_custom_plan'] from pg_proc
            where oid = 'public.search_sources(text,numeric,int,text[],timestamptz,public.content_status[],text,text)'::regprocedure),
  'empty search_path and no generic plan');
set local role anon;
select is(pg_temp.titles('zqbeta'), 'Inst', 'anon gets results');
select throws_ok($$insert into public.search_synonyms values ('x', 'y')$$, '42501', null, 'anon cannot write the vocabulary');
select throws_ok($$delete from public.chunk_search$$, '42501', null, 'anon cannot write the index');
reset role;
set local role authenticated;
select is(pg_temp.titles('zqbeta'), 'Inst', 'authenticated gets results');
reset role;

-- Stop words, long questions, rarity --------------------------------------------------------------------
select is(pg_temp.titles('como para el zqalpha'), 'Stop', 'stop words are not required');
select is(pg_temp.titles('como para el the of'), '', 'only stop words: no results, no error');
select is(pg_temp.titles(''), '', 'empty query');
select is(pg_temp.titles('& | ! :* '' %'), '', 'punctuation only');
select is(pg_temp.titles(null), '', 'null query');
select is(pg_temp.titles('hola necesito saber how can I zqalpha nothingelse whatever please'), 'Stop',
  'long question: not every word has to appear');
select is((select title from public.search_sources('zqcommon zqrare zqother', null, 50) order by score desc limit 1),
  'Both', 'more words matched ranks first');
select ok((select min(score) filter (where title = 'Rare') > max(score) filter (where title like 'Filler%') is not false
             from public.search_sources('zqcommon zqrare', null, 50)),
  'a rare word weighs more than a common one');

-- Equivalences (both languages), accents, names, versions ------------------------------------------------
select is(pg_temp.titles('instalar zqgamma'), 'InstEs,Inst', 'Spanish finds the accented word first, then the English one');
select ok(pg_temp.titles('instalar') like '%Inst,%' or pg_temp.titles('instalar') like '%,Inst%',
  '"instalar" finds "installation"');
select ok(pg_temp.titles('install') like '%InstEs%', '"install" finds "instalación"');
select is(pg_temp.titles('partidas guardadas'), 'Saves', '"partidas guardadas" finds "saves"');
select is(pg_temp.titles('backup'), 'Copia', '"backup" finds "copia de seguridad"');
select is(pg_temp.titles('sin internet'), 'Offline', '"sin internet" finds "offline"');
select is(pg_temp.titles('zqactualizacion'), 'Accent', 'accents do not matter');
select is(pg_temp.titles('ps5-zqpayload-manager'), 'Name', 'hyphenated name');
select is(pg_temp.titles('zqpayload'), 'Name', 'a part of the name');
select is(pg_temp.titles('ps5zqpayloadmanager'), 'Name', 'the name written together');
select is(pg_temp.titles('zq_tool'), 'Name', 'name with underscore');
select is(pg_temp.titles('9.00'), 'Version', 'version, written "v9.00" in the text');
select is(pg_temp.titles('14.42'), 'Version', 'version 14.42');

-- Similar names ------------------------------------------------------------------------------------------
select is((select string_agg(title || ':' || corrected_query, ',') from public.search_sources('what is zqkstuf')),
  'zqkstuff:what is zqkstuff', 'typo: searched with the similar name and said so');
select is((select corrected_query from public.search_sources('zqkstuff')), null, 'no correction when found');
select is((select string_agg(title || ':' || corrected_query, ',' order by score desc)
             from public.search_sources('Zqkstúf zqalpha')), 'zqkstuff:zqkstuff zqalpha,Stop:zqkstuff zqalpha',
  'corrected even if another word has results, whatever its accents and capitals');
select is((select corrected_query from public.search_sources('zqkstufz zqalpha') limit 1), 'zqkstuff zqalpha',
  'one letter changed');
select is((select corrected_query from public.search_sources('zqkstfuf') limit 1), 'zqkstuff', 'two letters swapped');
select is((select corrected_query from public.search_sources('qqqqqqqq zqalpha') limit 1), null,
  'nothing similar: the rest is searched, no correction');
select is(pg_temp.titles('qqqqqqqq'), '', 'nothing similar: nothing');
select is((select corrected_query from public.search_sources('zqbet zqkstuff') limit 1), null,
  'a word of the body that is not a name is not a correction target');
select pg_temp.doc(40, 'manual', 'ss/camel', 'https://example.org/40', 'Camel', 'load zqetaHEN first');
select is((select corrected_query from public.search_sources('zqetahne') limit 1), 'zqetahen',
  'mixed-case words of the text are names');
select pg_temp.doc(41, 'manual', 'ss/version2', 'https://example.org/41', 'zqCrux2', 'zqCrux2 beta10');
select is((select corrected_query from public.search_sources('beta11 zqalpha') limit 1), null,
  'versions are never corrected');
select is((select corrected_query from public.search_sources('9.01 zqalpha') limit 1), null,
  'numbers are never corrected');
select is((select corrected_query from public.search_sources('zqalpha zqkstuff') limit 1), null,
  'words that appear are never corrected');
select lives_ok($q$select * from public.search_sources('zqkstuf (a+b)* [c] \m \1 \ $^ {2,} ?: |')$q$,
  'regular expression characters and backslashes do no harm');
select is((select corrected_query from public.search_sources('\zqkstuf\ (.*)') limit 1), '\zqkstuff\ (.*)',
  'the rest of what was written is kept');

-- Title and project name ---------------------------------------------------------------------------------
select is(pg_temp.titles('zqtheta'), 'zqtheta guide,Plain', 'a match in the title ranks first');
select is(pg_temp.titles('zqproject'), 'ss/zqproject — README,Mention', 'the project itself before a mention');
update public.documents set title = 'zqrenamed' where external_id = 'ss/body';
select ok((select head @@ 'zqrenamed'::tsquery from public.document_search
            where document_id = 'a9000000-0000-0000-0000-000000000013'), 'the title index follows the document');
update public.chunks set content = 'zqreindexed' where document_id = 'a9000000-0000-0000-0000-000000000001';
select is(pg_temp.titles('zqreindexed'), 'Stop', 'the text index follows the chunk');

-- Firmware and age ---------------------------------------------------------------------------------------
select is(pg_temp.titles('zqlambda', 9.00), 'Fw9', 'firmware filter');
select is((select bool_and(firmware_match) from public.search_sources('zqlambda', 9.00)), true, 'firmware_match');
select is((select count(*) || ' ' || bool_or(firmware_match) from public.search_sources('zqlambda', 12.00)),
  '2 false', 'nothing for the firmware: any firmware, flagged');
select is(pg_temp.titles('zqkappa'), 'New,Old', 'age penalty');
select ok((select max(decay) filter (where title = 'Old') = 0.3 from public.search_sources('zqkappa')),
  'decay floor from search_settings');

-- Sources ------------------------------------------------------------------------------------------------
select is((select count(*)::int from public.search_sources('zqmu', null, 10)), 6,
  'releases capped per source (3) + readme + video and transcript');
select is((select string_agg(title, ',' order by title) from public.search_sources('zqmu') where title like 'Rel_'),
  'Rel4,Rel5,Rel6', 'the newest releases are kept');
select is((select count(distinct case when source_url like '%/releases/%' then 'r' else source_url end)::int
             from public.search_sources('zqmu', null, 2)), 2, 'result_limit counts sources, not fragments');
select ok((select count(*) from public.search_sources('zqmu', null, 1)) between 1 and 3, 'one source');

-- A video and its transcript are one source (CA13) -------------------------------------------------------
select is((select string_agg(title, ',' order by title) from public.search_sources('zqmu', null, 10)
            where source_url = 'https://www.youtube.com/watch?v=ssvid'), 'Transcript,Video', 'both documents enter');
select is((select count(distinct case when source_url like '%/releases/%' then 'r' else source_url end)::int
             from public.search_sources('zqmu', null, 10)), 3, 'releases, readme and video: three sources');
-- A video whose transcript scores far higher than its description, and three chunks of it.
select pg_temp.doc(50, 'youtube', 'ssvid2', 'https://www.youtube.com/watch?v=ssvid2', 'Far', 'zqnu');
select pg_temp.doc(51, 'youtube_transcript', 'ssvid2', 'https://www.youtube.com/watch?v=ssvid2', 'FarSpoken',
                   'zqnu zqxi zqpi');
insert into public.chunks (document_id, ordinal, content)
select 'a9000000-0000-0000-0000-000000000051', g, 'zqnu zqxi zqpi' from generate_series(1, 2) g;
select pg_temp.doc(52, 'manual', 'ss/other', 'https://example.org/52', 'Other', 'zqnu zqxi');
update public.search_settings set source_relevance_ratio = 0.9;
select is((select string_agg(title, ',' order by score desc) from public.search_sources('zqnu zqxi zqpi')
            where source_url like '%ssvid2'), 'FarSpoken,FarSpoken,Far',
  'the weaker half stays, and max_chunks_per_doc holds');
select is((select count(distinct source_url)::int from public.search_sources('zqnu zqxi zqpi', null, 2)), 2,
  'the two documents take one place of result_limit');
select is((select max(score) from public.search_sources('zqnu zqxi zqpi') where source_url like '%ssvid2'),
  (select max(score) from public.search_sources('zqnu zqxi zqpi', null, 50, array['transcripcion'])),
  'the source scores as its best fragment, not a sum');
update public.search_settings set max_chunks_per_source = 2;
select is((select string_agg(title, ',' order by score desc) from public.search_sources('zqnu zqxi zqpi')
            where source_url like '%ssvid2'), 'FarSpoken,Far', 'max_chunks_per_source: one of each');
update public.search_settings set max_chunks_per_source = 3, source_relevance_ratio = 0.5;
select is((select string_agg(title, ',') from public.search_sources('zqnu', null, 10, array['video'])),
  'Far', 'source_kinds video: only the video');
select is((select string_agg(distinct title, ',') from public.search_sources('zqnu', null, 10, array['transcripcion'])),
  'FarSpoken', 'source_kinds transcripcion: only the transcript');
update public.search_settings set transcripts_enabled = false;
select is((select string_agg(title, ',' order by title) from public.search_sources('zqnu')), 'Far,Other',
  'transcripts disabled: the video alone');
update public.search_settings set transcripts_enabled = true;
select is((select proconfig from pg_proc where oid = 'public.search_sources(text,numeric,int,text[],timestamptz,public.content_status[],text,text)'::regprocedure),
  array['search_path=""', 'plan_cache_mode=force_custom_plan'], 'the replaced function keeps its settings');

-- Filters ------------------------------------------------------------------------------------------------
select is((select string_agg(title, ',' order by title)
             from public.search_sources('zqmu', null, 10, array['readme', 'video'])), 'MultiReadme,Video', 'source_kinds');
select is((select count(*)::int from public.search_sources('zqkappa', null, 10, null, now() - interval '30 days')), 1,
  'published_after');
select is((select string_agg(title, ',') from public.search_sources('zqmu', null, 10, null, null, array['warning']::public.content_status[])),
  'Video', 'statuses');
select is((select count(*)::int from public.search_sources('zqmu', null, 10, null, null, array['deprecated']::public.content_status[])),
  0, 'deprecated never enters');
select is((select count(*)::int from public.search_sources('zqmu', null, 10, null, null, null, 'ss/multi')), 4,
  'repo (readme + 3 releases)');
select is((select string_agg(title, ',' order by title)
             from public.search_sources('zqmu', null, 10, null, null, null, null, 'UC-ss-1')), 'Transcript,Video', 'channel');
update public.search_settings set transcripts_enabled = false;
select is((select count(*)::int from public.search_sources('zqmu', null, 10, array['transcripcion'])), 0,
  'transcripts disabled');

-- The function the deployed web uses still needs every word ----------------------------------------------
select is((select count(*)::int from public.search_chunks_filtered('como zqbeta', null, null)), 0,
  'search_chunks_filtered unchanged');

select * from finish();
rollback;
