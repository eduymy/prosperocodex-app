-- SPEC009 / T2, T3b, T11b (CA11, CA13, CA14) — search_sources: word search without AI.
-- search_chunks_filtered is untouched.
begin;
select plan(142);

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

-- Project names written apart or together (D9, CA14) -----------------------------------------------------
delete from public.documents;
delete from public.firmware_compat;
update public.search_settings
   set transcripts_enabled = true, max_chunks_per_source = 3, source_relevance_ratio = 0.5,
       repo_fit_ratio = 0.65, repo_fit_share = 0.6, min_video_sources = 3, max_repo_sources_first = 5;

create function pg_temp.repo(n int, name text, body text, fmin numeric default null, fmax numeric default null)
returns void language sql as $$
  select pg_temp.doc(n, 'github', 'zz/' || name || ':readme', 'https://github.com/zz/' || name,
                     'zz/' || name || ' — README', body, 3, fmin, fmax);
$$;
create function pg_temp.video(n int, body text) returns void language sql as $$
  select pg_temp.doc(n, 'youtube', 'zzvid' || n, 'https://www.youtube.com/watch?v=zzvid' || n, 'Video' || n, body);
$$;
-- The URL of the first result, without its host.
create function pg_temp.first(q text) returns text language sql as $$
  select regexp_replace(source_url, '^https://(github\.com/zz/|www\.youtube\.com/)', '')
    from public.search_sources(q, null, 10) order by score desc, text_rank limit 1;
$$;
create function pg_temp.named(q text) returns text language sql as $$
  select coalesce(string_agg(name, ',' order by first_word), '') from public.search_named(q);
$$;

select is(public.search_parts('ShadowMountPlus') || public.search_parts('PS5_MihawkOS') || public.search_parts('kstuff-ng'),
  array['shadow', 'mount', 'plus', 'ps5', 'mihawk', 'os', 'kstuff', 'ng'], 'parts of a name');

select pg_temp.repo(201, 'ProsperoStore', 'ProsperoStore is a catalog');
select pg_temp.repo(202, 'ps5upload', 'ps5upload sends files');
select pg_temp.repo(203, 'onionHEN', 'onionHEN enabler');
select pg_temp.repo(204, 'ShadowMountPlus', 'ShadowMountPlus mounts images');
select pg_temp.repo(205, 'kstuff-ng', 'kstuff-ng patches');
select pg_temp.repo(206, 'homebrew-store', 'homebrew-store for anyone');
select pg_temp.repo(207, 'ps5-jailbreak', 'ps5-jailbreak steps');
-- Videos that say the loose words far more often than the repositories do.
select pg_temp.video(210, 'prospero store upload ps5 onion hen shadow mount kstuff ng prospero store onion');
select pg_temp.video(211, 'kstuff ng kstuff ng release news for the homebrew store on ps5');
select pg_temp.doc(212, 'manual', 'ss/tienda', 'https://example.org/212', 'Tienda', 'una tienda cualquiera');

select is(pg_temp.first('prospero store'), 'ProsperoStore', '"prospero store" is ProsperoStore');
select is(pg_temp.first('prosperostore'), 'ProsperoStore', 'written together');
select is(pg_temp.first('ps5 upload'), 'ps5upload', '"ps5 upload" is ps5upload');
select is(pg_temp.first('ps5-upload'), 'ps5upload', 'with a hyphen');
select is(pg_temp.first('ps5upload'), 'ps5upload', 'ps5upload together');
select is(pg_temp.first('onion hen'), 'onionHEN', '"onion hen" is onionHEN');
select is(pg_temp.first('onionhen'), 'onionHEN', 'onionhen together');
select is(pg_temp.first('shadow mount'), 'ShadowMountPlus', 'the start of a name');
select is(pg_temp.first('shadowmount'), 'ShadowMountPlus', 'the start of a name, together');
select is(pg_temp.first('kstuff ng'), 'kstuff-ng', '"kstuff ng" before the videos about it');
select is(pg_temp.first('kstuffng'), 'kstuff-ng', 'kstuffng together');
select is((select count(*)::int from public.search_sources_once('prospero store') where title = 'Tienda'), 0,
  'the words of a name are not searched one by one ("store" is not "tienda")');
select ok((select score from public.search_sources('prospero store') where title = 'Tienda')
          < (select min(score) from public.search_sources_once('prospero store')),
  '...except to fill the page, below everything with the name');
select is((select string_agg(distinct corrected_query, ',') from public.search_sources('prospro store')),
  'prosperostore', 'a name written apart with a mistake');
select is(pg_temp.first('prospro store'), 'ProsperoStore', 'and its repository comes first');

-- General words do not name a project by chance.
select is(pg_temp.named('homebrew store ps5'), '', '"homebrew store" is not a project name here');
select is(pg_temp.named('ps5 jailbreak'), '', 'neither is "ps5 jailbreak"');
select is(pg_temp.named('como hacer backup'), '', 'nor a plain question');
select is(pg_temp.named('homebrew-store'), 'homebrewstore', 'typed with a hyphen, it is');
select is(pg_temp.named('ps5jailbreak'), 'ps5jailbreak', 'written together, it is');
select is(pg_temp.named('shadow of mount'), '', 'only words in a row');

-- The matrix and the mixed-case words of the texts.
insert into public.github_repos (full_name, category) values ('zz/zqchain', 'tools') on conflict do nothing;
insert into public.firmware_compat (id, name, kind, repo_full_name, firmware_max, state, source_url, verified_at)
values ('zq-relapse', 'Zqrelapse Exploit', 'exploit', 'zz/zqchain', 13.60, 'works', 'https://github.com/zz/zqchain', current_date),
       ('zq-ghost', 'Zqghost Thing', 'tools', null, 13.60, 'works', 'https://github.com/zz/zqghost', current_date);
select pg_temp.repo(220, 'zqchain', 'a webkit chain called Zqrelapse Exploit');
select pg_temp.video(221, 'exploit exploit zqrelapse news exploit');
select is(pg_temp.first('zqrelapse exploit'), 'zqchain', 'a matrix name of several words leads to its repository');
select is(pg_temp.named('zqghost thing'), '', 'a matrix name that no text has does not swallow its words');
select pg_temp.video(222, 'load zqmegaHEN today');
select is(pg_temp.first('zqmega hen'), 'watch?v=zzvid222', 'a mixed-case word of the texts, written apart');

-- The named project and the filters.
select is((select count(*)::int from public.search_sources('prospero store', null, 10, array['video'])
            where source_kind <> 'youtube'), 0, 'source filter: only videos');
select is((select count(distinct document_id)::int from public.search_sources('prospero store', null, 10, null, null, null, 'zz/ProsperoStore')),
  1, 'repo filter');
update public.chunks set firmware_min = null, firmware_max = 5.00
 where document_id = 'a9000000-0000-0000-0000-000000000201';
select is((select count(*)::int from public.search_sources('prospero store', 9.00)
            where source_url = 'https://github.com/zz/ProsperoStore'), 0, 'the named project obeys the firmware');

-- Repositories before videos (D10) -----------------------------------------------------------------------
delete from public.documents;
select pg_temp.doc(300 + g, 'manual', 'ss/f' || g, 'https://example.org/f' || g, 'F' || g, 'zqcommon')
  from generate_series(1, 30) g;
select pg_temp.repo(401, 'aaa', 'zqalfa zqbravo');
select pg_temp.repo(402, 'bbb', 'zqalfa among many other words');
select pg_temp.video(410, 'zqalfa zqbravo zqalfa zqbravo');
select is((select string_agg(regexp_replace(source_url, '^.*(/|=)', ''), ',' order by score desc)
             from public.search_sources('zqalfa zqbravo')), 'aaa,zzvid410,bbb',
  'a repository that fits, then the videos, then one that barely matches');
select is((select string_agg(regexp_replace(source_url, '^.*(/|=)', ''), ',' order by text_rank)
             from public.search_sources('zqalfa zqbravo')), 'aaa,zzvid410,bbb', 'text_rank says the same');
select ok((select max(score) filter (where source_url like '%/aaa') > max(score) filter (where source_kind = 'youtube')
             from public.search_sources('zqalfa zqbravo')), 'the order is in score, which the web sorts by');
update public.search_settings set repo_fit_share = 0;
update public.search_settings set repo_fit_ratio = 0;
select is((select string_agg(regexp_replace(source_url, '^.*(/|=)', ''), ',' order by score desc)
             from public.search_sources('zqalfa zqbravo')), 'aaa,bbb,zzvid410', 'the limits come from search_settings');
update public.search_settings set max_repo_sources_first = 1;
select is((select string_agg(regexp_replace(source_url, '^.*(/|=)', ''), ',' order by score desc)
             from public.search_sources('zqalfa zqbravo')), 'aaa,zzvid410,bbb', 'max_repo_sources_first');
update public.search_settings set max_repo_sources_first = 50;

select pg_temp.repo(420 + g, 'many' || g, 'zqalfa zqbravo zqalfa zqbravo') from generate_series(1, 12) g;
select pg_temp.video(411, 'zqalfa zqbravo');
select pg_temp.video(412, 'zqalfa zqbravo');
select pg_temp.video(413, 'zqalfa zqbravo');
select is((select count(*) filter (where source_kind = 'youtube') || ' of ' || count(*)
             from public.search_sources('zqalfa zqbravo', null, 10)), '3 of 10',
  'repositories do not take every card: min_video_sources');
update public.search_settings set min_video_sources = 0;
select is((select count(*)::int from public.search_sources('zqalfa zqbravo', null, 10) where source_kind = 'youtube'),
  0, 'min_video_sources = 0');
update public.search_settings set min_video_sources = 3;

-- Both cards of a repository move together.
delete from public.documents where external_id like 'zz/many%';
select pg_temp.doc(440, 'github', 'zz/aaa:release:1', 'https://github.com/zz/aaa/releases/tag/v1', 'zz/aaa v1',
                   'zqalfa');
update public.search_settings set repo_fit_ratio = 0.65, repo_fit_share = 0.6, max_repo_sources_first = 5,
       source_relevance_ratio = 0;
select ok((select min(score) filter (where source_url like '%/aaa%') > max(score) filter (where source_kind = 'youtube')
             from public.search_sources('zqalfa zqbravo')), 'if one card of a repository fits, its releases go with it');

-- The index, permissions and settings -----------------------------------------------------------------
select is((select project from public.document_search where document_id = 'a9000000-0000-0000-0000-000000000440'),
  array['aaa'], 'the project name follows the document');
update public.documents set external_id = 'zz/ZqRenamed:release:1' where id = 'a9000000-0000-0000-0000-000000000440';
select is((select project from public.document_search where document_id = 'a9000000-0000-0000-0000-000000000440'),
  array['zq', 'renamed'], 'also when it changes');
set local role anon;
select is(pg_temp.named('zq renamed'), 'zqrenamed', 'anon can use search_named');
reset role;
select is((select prosecdef from pg_proc where oid = 'public.search_named(text)'::regprocedure), false,
  'search_named is security invoker');
select throws_ok($$update public.search_settings set repo_fit_ratio = 1.5$$, '23514', null, 'repo_fit_ratio check');
select throws_ok($$update public.search_settings set max_repo_sources_first = -1$$, '23514', null, 'repos first check');
select ok(not has_column_privilege('authenticated', 'public.search_settings', 'repo_fit_ratio', 'update'),
  'the panel does not edit the new limits');

-- Questions, scene words and the first word of a project keep the natural order (D10) ------------------
select is((select string_agg(q, ',' order by n) from unnest(array[
    '¿kstuff', 'Cómo instalar kstuff', 'que es kstuff', 'qué es un hen', 'error 0x80b10001', 'what is a hen',
    'kstuff vs etahen', 'se puede hacer jailbreak', 'ftp not working', 'is there a ftp server']) with ordinality u(q, n)
  where not public.search_is_question(q)), null, 'questions, in both languages');
select is((select string_agg(q, ',' order by n) from unnest(array[
    'ftp server ps5', 'best payload loader for ps5', 'homebrew store', 'kstuff 1.05', 'prospero store',
    'whatsapp', 'quest tools', 'canary']) with ordinality u(q, n)
  where public.search_is_question(q)), null, 'names and topics are not questions');
select ok(public.search_is_broad('ps5 jailbreak') and public.search_is_broad('jailbreak 9.00 para PS5'),
  'only scene words');
select ok(not public.search_is_broad('homebrew store') and not public.search_is_broad('ftp server ps5')
          and not public.search_is_broad(''), 'a subject is not broad');

delete from public.documents;
select pg_temp.doc(500 + g, 'manual', 'ss/q' || g, 'https://example.org/q' || g, 'Q' || g, 'zqcommon')
  from generate_series(1, 30) g;
select pg_temp.repo(601, 'zqled-ng', 'zqled patches');
select pg_temp.doc(602, 'github', 'zz/zqled-ng:release:1', 'https://github.com/zz/zqled-ng/releases/tag/v1',
                   'zz/zqled-ng v1', 'zqled release 1.05');
select pg_temp.repo(603, 'zqother', 'zqled zqled zqled 1.05 among many other words of this long readme');
select pg_temp.video(610, 'zqled 1.05 zqled 1.05 zqled 1.05 zqled zqled');  -- more often than zqother: no tie
create function pg_temp.order_of(q text) returns text language sql as $$
  select string_agg(regexp_replace(regexp_replace(source_url, '/releases/.*$', '#rel'), '^.*(/|=)', ''), ','
                    order by score desc, text_rank)
    from public.search_sources(q, null, 10);
$$;
update public.search_settings set repo_fit_ratio = 0, repo_fit_share = 0;

select ok(pg_temp.order_of('zqled 1.05') ~ '^zqled-ng(#rel)?,zqled-ng(#rel)?,zzvid610,zqother$',
  'the first word of a project: its cards first, then the natural order');
select ok(pg_temp.order_of('que es zqled') ~ '^zqled-ng(#rel)?,zqled-ng(#rel)?,zzvid610,zqother$',
  'the same in a question');
select is((select max(score) < 10000 from public.search_sources('how about 1.05')), true,
  'in a question without a project, no tier is added');
select pg_temp.repo(604, 'zqftpd', 'zqftpx transfer');
select pg_temp.video(611, 'zqftpx zqftpx transfer zqftpx');
select is(pg_temp.order_of('zqftpx transfer'), 'zqftpd,zzvid611', 'a topic: the repository first');
select is(pg_temp.order_of('how to zqftpx transfer'), 'zzvid611,zqftpd', 'a question: relevance decides');
update public.search_settings set question_natural_order = false;
select is(pg_temp.order_of('how to zqftpx transfer'), 'zqftpd,zzvid611', 'question_natural_order = false');
update public.search_settings set question_natural_order = true;
set local role anon;
select is(pg_temp.order_of('how to zqftpx transfer'), 'zzvid611,zqftpd', 'anon gets the same');
reset role;

-- A joined name never leaves the page almost empty ------------------------------------------------------
delete from public.documents;
delete from public.firmware_compat;
select pg_temp.doc(700 + g, 'manual', 'ss/z' || g, 'https://example.org/z' || g, 'Z' || g, 'zqcommon')
  from generate_series(1, 30) g;
insert into public.firmware_compat (id, name, kind, repo_full_name, firmware_max, state, source_url, verified_at)
values ('zq-norepo', 'Zqlapse Zqploit', 'exploit', null, 13.60, 'works', 'https://github.com/zz/zqnorepo', current_date);
select pg_temp.video(801, 'the Zqlapse Zqploit chain explained');
select pg_temp.doc(802, 'manual', 'ss/l1', 'https://example.org/l1', 'L1', 'zqlapse zqlapse zqlapse news');
select pg_temp.doc(803, 'manual', 'ss/l2', 'https://example.org/l2', 'L2', 'zqploit zqploit zqploit news');
select pg_temp.doc(804, 'manual', 'ss/l3', 'https://example.org/l3', 'L3', 'zqploit and zqlapse apart');
create function pg_temp.page(q text, lim int default 10, fw numeric default null) returns text language sql as $$
  select string_agg(title, ',' order by score desc, text_rank) from public.search_sources(q, fw, lim);
$$;

select is((select count(*)::int from public.search_sources_once('zqlapse zqploit')), 1,
  'as one term, only what has the whole name');
select ok(pg_temp.page('zqlapse zqploit') ~ '^Video801,(L[123],){2}L[123]$',
  'the whole name first, then the sources with some of its words');
select is((select string_agg(text_rank::text, ',' order by score desc) from public.search_sources('zqlapse zqploit')),
  '1,2,3,4', 'text_rank follows the same order');
select ok((select min(score) > 0 from public.search_sources('zqlapse zqploit')), 'positive scores');
select ok(pg_temp.page('zqlapse zqploit', 2) ~ '^Video801,L[123]$', 'result_limit holds');
select is(pg_temp.page('zqlapse zqploit', 1), 'Video801', 'nothing to fill: one search');
select is((select string_agg(title, ',') from public.search_sources('zqlapse zqploit', null, 10, array['video'])),
  'Video801', 'the filters apply to what fills the page');
update public.chunks set firmware_min = 14.00
 where document_id = 'a9000000-0000-0000-0000-000000000802';
select ok(pg_temp.page('zqlapse zqploit', 10, 9.00) !~ 'L1' and pg_temp.page('zqlapse zqploit', 10, 9.00) ~ '^Video801,L',
  'another firmware does not fill the page of the one asked');

-- The same with a mixed-case word of the texts.
select pg_temp.video(810, 'load zqetaHEN today');
select pg_temp.doc(811, 'manual', 'ss/e1', 'https://example.org/e1', 'E1', 'zqeta build notes');
select is(pg_temp.page('zqeta hen'), 'Video810,E1', 'a word of the texts written apart');
select is(public.search_loose('zqeta hen news'), 'zqeta y hen news', 'the words of a name, apart');
select is(public.search_loose('zqcommon words'), null, 'nothing to take apart without a name');
set local role anon;
select is(pg_temp.page('zqeta hen'), 'Video810,E1', 'anon gets the same');
reset role;
select ok(has_function_privilege('anon', 'public.search_sources(text,numeric,int,text[],timestamptz,public.content_status[],text,text)', 'execute')
          and not (select prosecdef from pg_proc where oid = 'public.search_loose(text)'::regprocedure),
  'permissions of the new functions');

select * from finish();
rollback;
