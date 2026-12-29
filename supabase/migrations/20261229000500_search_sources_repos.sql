-- SPEC009 / T11b — Repositories first (D9, D10, RNF1; CA14).
--
-- Additive: search_sources, search_concepts and search_correct keep signature, columns and grants.
--   * D9: words in a row that together spell a project name ("prospero store", "shadow mount") count as
--     that name, and as nothing else. Names come from repositories with documents, the firmware matrix
--     and, for two or more words, the mixed-case words of the texts (public.search_named).
--   * D10: sources are ordered by tier and then by score: the named project; repositories that really
--     fit; videos (and manual entries); repositories that barely match. tier * 10000 is added to
--     `score`, because the published web orders its cards by it. At most max_repo_sources_first
--     repository sources go before the videos, and the best videos keep their place in the results.
--   * D10 (questions): tiers only order a search for a name or a topic. A question, a search made of
--     scene words ("ps5 jailbreak") or of the first word of a project ("kstuff 1.05") keeps the natural
--     order (relevance and age), after the named project.

-- Weights and limits (rule 4) -----------------------------------------------------------------------
alter table public.search_settings
  -- A repository goes before the videos when its score is at least this share of the mean of the best
  -- videos (as many as min_video_sources)...
  add column repo_fit_ratio    numeric(4, 2) not null default 0.65
    constraint search_settings_repo_fit_ratio_check check (repo_fit_ratio between 0 and 1),
  -- ...and it has at least this share (by rarity) of what was asked (see `share` in search_sources).
  add column repo_fit_share    numeric(4, 2) not null default 0.60
    constraint search_settings_repo_fit_share_check check (repo_fit_share between 0 and 1),
  -- Videos that keep their place among the results when there are that many that match.
  add column min_video_sources int not null default 3
    constraint search_settings_min_videos_check check (min_video_sources between 0 and 50),
  -- At most these many sources of repositories that fit go before the videos (the named project apart).
  add column max_repo_sources_first int not null default 5
    constraint search_settings_repos_first_check check (max_repo_sources_first between 0 and 50),
  -- false: repositories go before the videos also for questions.
  add column question_natural_order boolean not null default true;

-- Project names -------------------------------------------------------------------------------------
-- "ShadowMountPlus" -> {shadow,mount,plus}; "kstuff-ng" -> {kstuff,ng}; "ps5upload" -> {ps5upload}.
create function public.search_parts(name text)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select array_remove(
    regexp_split_to_array(
      lower(extensions.unaccent('extensions.unaccent'::regdictionary,
            regexp_replace(coalesce(name, ''), '([a-z])([A-Z])', '\1 \2', 'g'))),
      '[^a-z0-9]+'),
    '');
$$;

alter table public.document_search add column project text[];

create or replace function public.document_search_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.document_search (document_id, head, project)
  values (new.id, public.search_head_vector(new.source_kind, new.title, new.external_id),
          case when new.source_kind = 'github'
               then nullif(public.search_parts(split_part(split_part(new.external_id, ':', 1), '/', 2)), '{}') end)
  on conflict (document_id) do update set head = excluded.head, project = excluded.project
    where (public.document_search.head, public.document_search.project)
          is distinct from (excluded.head, excluded.project);
  return null;
end;
$$;

update public.document_search ds
   set project = nullif(public.search_parts(split_part(split_part(d.external_id, ':', 1), '/', 2)), '{}')
  from public.documents d
 where d.id = ds.document_id and d.source_kind = 'github';
analyze public.document_search;

-- Words that are common in questions about the scene, besides those of the vocabulary.
create function public.search_general_words()
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select string_to_array(
    'ps4 ps5 playstation sony console jailbreak homebrew hen payload payloads loader autoloader host '
    'exploit kernel webkit firmware fw linux app apps file files manager installer install pkg news '
    'update backup save saves game games emulator server ftp web kit disc usb pc research cheats '
    'loaders tools themes downloader manual play super multi auto open mini easy simple custom lite full make show', ' ');
$$;

-- A question, told apart by the words that search_concepts drops as empty.
create function public.search_is_question(query_text text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(query_text, '') ~ '[?¿]'
      or lower(extensions.unaccent('extensions.unaccent'::regdictionary, left(coalesce(query_text, ''), 500)))
         ~ ('\m(como|que|cual|cuales|cuando|donde|se puede|puedo|puede|necesito|necesita|diferencias?|'
            'error|errores|falla|fallo|no funciona|how|what|whats|which|why|when|where|can|does|is there|'
            'differences?|vs|versus|errors|fails|failed|not working)\M');
$$;

-- Nothing but the scene itself ("ps5 jailbreak 9.00"): no project and no particular subject.
create function public.search_is_broad(query_text text)
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(bool_and(w !~ '[a-z]' or w = any (string_to_array(
           'ps4 ps5 playstation sony console consoles consola consolas jailbreak jailbreaks jailbroken '
           'homebrew exploit exploits firmware fw version '
           'a al con de del el en la las lo los mi para por y o an and for my of on in the to with', ' '))), false)
    from unnest(string_to_array(public.search_words(query_text), ' ')) w
   where w <> '';
$$;

-- The project names written in a query: one row per run of words, longest runs first, none overlapping.
-- A run counts when joined it is a whole project name, or its first two or more parts. Runs made only of
-- general words ("ps5 jailbreak", "homebrew store") do not count, unless written together or hyphenated.
create function public.search_named(query_text text)
returns table (first_word int, words text[], name text, parts text[], is_prefix boolean, repo_keys text[])
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  stopwords constant text[] := string_to_array(
    'a al con como de del el en es la las lo los me mi no o para por que se si sin su un una y '
    'an and are at be by can do for from how i in is it my of on or the to use what with', ' ');
  general constant text[] := public.search_general_words();
  q      text := left(coalesce(query_text, ''), 500);
  typed  text[];
  taken  int[] := '{}';
  r      record;
begin
  -- Names typed with hyphens or underscores are meant as names.
  select coalesce(array_agg(regexp_replace(n, '[-_]', '', 'g')), '{}') into typed
    from public.search_names(q) n;

  for r in
    with w as materialized (
      select u.word, u.pos::int as pos
        from unnest(string_to_array(public.search_words(q), ' ')) with ordinality u(word, pos)
       where u.pos <= 32 and u.word <> ''
    ),
    spans as materialized (
      select a.pos as i, b.pos as j,
             array_agg(c.word order by c.pos) as words,
             string_agg(c.word, '' order by c.pos) as joined,
             bool_or(c.word <> all (stopwords || general)
                     and not exists (select 1 from public.search_synonyms y where y.term = c.word)) as distinctive,
             bool_or(c.word = any (stopwords)) as has_stopword
        from w a
        join w b on b.pos between a.pos and a.pos + 4
        join w c on c.pos between a.pos and b.pos
       group by a.pos, b.pos
      having length(string_agg(c.word, '')) >= 4
    ),
    names as materialized (
      select distinct ds.project as parts, array_to_string(ds.project, '') as repo
        from public.document_search ds where ds.project is not null
      union
      select public.search_parts(v.alias),
             nullif(array_to_string(public.search_parts(split_part(f.repo_full_name, '/', 2)), ''), '')
        from public.firmware_compat f
       cross join lateral (values (f.name), (f.id)) v(alias)
    ),
    forms as materialized (
      select array_to_string(n.parts[1:k], '') as form, n.parts[1:k] as parts,
             k < cardinality(n.parts) as is_prefix, n.repo
        from names n
       cross join lateral generate_series(least(2, cardinality(n.parts)), cardinality(n.parts)) k
    ),
    found as (
      select sp.i, sp.j, sp.words, sp.joined, min(f.parts) as parts, bool_and(f.is_prefix) as is_prefix,
             -- a whole name wins over the start of a longer one
             coalesce(array_agg(distinct f.repo) filter (where not f.is_prefix and f.repo is not null),
                      '{}') as whole,
             coalesce(array_agg(distinct f.repo) filter (where f.repo is not null), '{}') as started
        from spans sp
        join forms f on f.form = sp.joined
       where sp.distinctive or sp.joined = any (typed) or (cardinality(sp.words) >= 3 and not f.is_prefix)
       group by sp.i, sp.j, sp.words, sp.joined
    ),
    projects as materialized (
      -- some text has the name (a matrix project without documents must not swallow its words)
      select p.* from found p
       where exists (select 1 from public.chunk_search cs
                      where cs.tsv @@ (case when p.is_prefix then to_tsquery('simple', p.joined || ':*')
                                            else plainto_tsquery('simple', p.joined) end
                                       || phraseto_tsquery('simple', array_to_string(p.words, ' '))))
          or exists (select 1 from public.document_search ds
                      where ds.head @@ to_tsquery('simple', p.joined || ':*'))
    ),
    -- Mixed-case words of the texts ("eta hen" -> "etaHEN"): the same words, no repository to lead.
    asked as materialized (
      select sp.i, sp.j, sp.words, sp.joined
        from spans sp
       where sp.j > sp.i and sp.distinctive and not sp.has_stopword and length(sp.joined) >= 5
         and not exists (select 1 from projects p where p.i = sp.i and p.j = sp.j)
    ),
    marks as materialized (
      -- one pass over the texts for all the runs
      select distinct m.mark
        from public.chunk_search cs
       cross join lateral unnest(cs.names) m(mark)
       where cs.names && (select coalesce(array_agg(a.joined), '{}') from asked a)
    )
    select p.i, p.j, p.words, p.joined, p.parts, p.is_prefix,
           case when p.is_prefix then p.started else p.whole end as repos, p.j - p.i as size
      from projects p
    union all
    select a.i, a.j, a.words, a.joined, a.words, false, '{}'::text[], a.j - a.i
      from asked a
     where a.joined in (select m.mark from marks m)
    order by 8 desc, 1
  loop
    continue when exists (select 1 from generate_series(r.i, r.j) g where g = any (taken));
    taken := taken || array(select generate_series(r.i, r.j));
    first_word := r.i;
    words := r.words;
    name := r.joined;
    parts := r.parts;
    is_prefix := r.is_prefix;
    repo_keys := r.repos;
    return next;
  end loop;
end;
$$;

-- Query -> concepts (as before, plus the named projects) ----------------------------------------
create or replace function public.search_concepts(query_text text, max_terms int)
returns table (concept int, word text, term tsquery)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  stopwords constant text[] := string_to_array(
    'a al algo como con cual cuales cuando de del desde donde el ella en entre era es esa ese eso esta '
    'este esto estan hace hacer hago hacemos hay la las le les lo los mas me mi mis muy necesito necesita '
    'no o para pero por porque puede puedo pueden puedes que quien quiero quisiera se ser si sin sirve '
    'sobre son su sus tambien te tengo tiene tu un una uno unos unas usar uso y ya yo '
    'about an and any are as at be been but by can could do does for from get has have how i if in into '
    'is it its my need needs of on or should so that the their them there these this to us use using '
    'want was we what when where which who why will with would you your '
    -- words that say what kind of answer is wanted, not what about
    'diferencia diferencias difference differences entre between vs versus', ' ');
  q      text := left(coalesce(query_text, ''), 500);
  rest   text;
  n      int := 0;
  seen   text[] := '{}';
  r      record;
  w      text;
  g      text;
  terms  text[];
  named  text[] := '{}';
begin
  rest := ' ' || public.search_words(q) || ' ';

  -- Words that name a project count as that name and nothing else (D9): joined, or in a row.
  for r in select * from public.search_named(q) m order by m.first_word loop
    exit when n >= max_terms;
    n := n + 1;
    named := named || array_to_string(r.words, '');
    rest := replace(rest, ' ' || array_to_string(r.words, ' ') || ' ', ' ');
    return query
      select n, null::text, v.t
        from (values (case when r.is_prefix then to_tsquery('simple', quote_literal(r.name) || ':*')
                           else plainto_tsquery('simple', r.name) end),
                     (phraseto_tsquery('simple', array_to_string(r.words, ' '))),
                     (phraseto_tsquery('simple', array_to_string(r.parts, ' ')))) v(t)
       where numnode(v.t) > 0;
  end loop;

  -- Hyphenated names: the joined form or the words in a row.
  for r in select s as name from public.search_names(q) s order by s loop
    exit when n >= max_terms;
    continue when regexp_replace(r.name, '[-_]', '', 'g') = any (named);
    n := n + 1;
    return query
      select n, null::text, v.t
        from (values (plainto_tsquery('simple', regexp_replace(r.name, '[-_]', '', 'g'))),
                     (phraseto_tsquery('simple', regexp_replace(r.name, '[-_]', ' ', 'g')))) v(t)
       where numnode(v.t) > 0;
  end loop;

  -- Phrases of the vocabulary first (longest first), so their words are not searched one by one.
  for r in select s.concept as c, s.term as t from public.search_synonyms s
            where s.term like '% %' order by length(s.term) desc, s.term loop
    if position(' ' || r.t || ' ' in rest) > 0 then
      rest := replace(rest, ' ' || r.t || ' ', ' ');
      if not r.c = any (seen) and n < max_terms then
        seen := seen || r.c;
        n := n + 1;
        return query
          select n, null::text,
                 case when s.term like '%*' then to_tsquery('simple', quote_literal(rtrim(s.term, '*')) || ':*')
                      else phraseto_tsquery('simple', s.term) end
            from public.search_synonyms s where s.concept = r.c;
      end if;
    end if;
  end loop;

  for w in
    select u.word from unnest(string_to_array(btrim(rest), ' ')) with ordinality u(word, pos)
     where (length(u.word) > 1 or u.word ~ '[0-9]') and not u.word = any (stopwords)
     group by u.word order by min(u.pos)
  loop
    exit when n >= max_terms;
    -- Singular and plural.
    terms := array[w];
    if w ~ '^[a-z]{4,}$' then
      terms := terms || case when w like '%s' then left(w, -1) else w || 's' end;
    end if;
    select s.concept into g from public.search_synonyms s
     where s.term = any (terms)
        or (s.term like '%*' and s.term not like '% %' and starts_with(w, rtrim(s.term, '*')))
     order by s.concept limit 1;
    if g is not null then
      continue when g = any (seen);
      seen := seen || g;
    end if;
    n := n + 1;
    return query
      select n, case when g is null then w end,
             case when v.t like '%*' then to_tsquery('simple', quote_literal(rtrim(v.t, '*')) || ':*')
                  else phraseto_tsquery('simple', v.t) end
        from (select unnest(terms) as t
              union
              select s.term from public.search_synonyms s where s.concept = g) v
       where v.t like '%*'
          or not exists (select 1 from public.search_synonyms p
                          where p.concept = g and p.term like '%*'
                            and starts_with(v.t, rtrim(p.term, '*')));
  end loop;
end;
$$;

-- Mistyped words ------------------------------------------------------------------------------------
create or replace function public.search_correct(query_text text, max_terms int, min_similarity numeric)
returns text
language plpgsql
stable
security invoker
set search_path = ''
-- "Is this word anywhere?" would otherwise read the whole table once per absent word (250 ms).
set enable_seqscan = off
as $$
declare
  q       text := normalize(left(coalesce(query_text, ''), 500), nfc);
  missing text[];
  fixes   jsonb;
  result  text;
  span    record;
  apart   text;
begin
  -- A project name written apart with a mistake ("prospro store"): one letter of difference in the
  -- joined form, and at least one of the words found nowhere.
  if not exists (select 1 from public.search_named(q)) then
  for span in
    with w as materialized (
      select u.word, u.pos::int as pos
        from unnest(string_to_array(public.search_words(q), ' ')) with ordinality u(word, pos)
       where u.pos <= 32
    )
    select array_agg(c.word order by c.pos) as words, string_agg(c.word, '' order by c.pos) as joined
      from w a
      join w b on b.pos between a.pos + 1 and a.pos + 2
      join w c on c.pos between a.pos and b.pos
     group by a.pos, b.pos
    having length(string_agg(c.word, '')) >= 9 and bool_and(c.word ~ '^[a-z0-9]+$')
     order by a.pos, b.pos
  loop
    select p.key into apart
      from (select distinct array_to_string(d.project, '') as key
              from public.document_search d where d.project is not null) p
     where abs(length(p.key) - length(span.joined)) <= 1
       and extensions.levenshtein_less_equal(p.key, span.joined, 1) = 1
       and exists (select 1 from unnest(span.words) x(word)
                    where x.word ~ '^[a-z]{4,}$'
                      and not exists (select 1 from public.chunk_search cs
                                       where cs.tsv @@ plainto_tsquery('simple', x.word))
                      and not exists (select 1 from public.document_search ds
                                       where ds.head @@ plainto_tsquery('simple', x.word)))
     order by p.key
     limit 1;
    if apart is not null then
      result := regexp_replace(q, array_to_string(span.words, '[^[:alnum:]]+'), apart, 'i');
      if result <> q then
        q := result;
        exit;
      end if;
    end if;
  end loop;
  end if;
  result := null;

  -- A word that ends in a digit is a version or a model ("beta11", "ps5").
  select array_agg(u.word) into missing
    from (
      select k.word
        from public.search_concepts(q, max_terms) k
       where k.word ~ '^[a-z][a-z0-9]{2,}[a-z]$'
       group by k.concept, k.word
      having not bool_or(exists (select 1 from public.chunk_search cs where cs.tsv @@ k.term)
                      or exists (select 1 from public.document_search ds where ds.head @@ k.term))
    ) u;
  if missing is null then
    return nullif(q, normalize(left(coalesce(query_text, ''), 500), nfc));
  end if;

  -- The cheap measures first, for every pair; the rest only for the few that pass them.
  with vocabulary as materialized (
    select l.name
      from (select unnest(tsvector_to_array(ds.head)) as name from public.document_search ds
            union
            select unnest(cs.names) from public.chunk_search cs) l
     where length(l.name) >= 4 and l.name ~ '^[a-z0-9]*[a-z][a-z0-9]*$'
  ),
  pairs as materialized (
    select m.word, v.name,
           extensions.similarity(v.name, m.word) as similarity,
           case when abs(length(v.name) - length(m.word)) <= 1
                then extensions.levenshtein_less_equal(v.name, m.word, 2) end as edits
      from unnest(missing) m(word)
     cross join vocabulary v
  ),
  candidates as (
    select p.word, p.name, p.similarity,
           -- Two swapped letters are two edits of the same length: only then is it worth checking.
           coalesce((p.edits = 1 and length(p.word) >= 5)
             or (p.edits = 2 and length(p.name) = length(p.word) and exists (
                   select 1 from generate_series(1, length(p.word) - 1) i
                    where p.name = overlay(p.word placing reverse(substr(p.word, i, 2)) from i for 2))),
             false) as close
      from pairs p
     where (p.similarity >= min_similarity or p.edits <= 2)
       -- Never another number: "crux" is not "crux2".
       and regexp_replace(p.name, '[^0-9]', '', 'g') = regexp_replace(p.word, '[^0-9]', '', 'g')
  )
  select jsonb_object_agg(best.word, best.name) into fixes
    from (
      select distinct on (c.word) c.word, c.name
        from candidates c
       where c.close or c.similarity >= min_similarity
       order by c.word, c.close desc, c.similarity desc, c.name) best;
  if fixes is null then
    return nullif(q, normalize(left(coalesce(query_text, ''), 500), nfc));
  end if;

  -- Word by word over what was written, so accents and capitals do not matter and nothing the user
  -- typed is ever read as a pattern.
  select string_agg(coalesce(fixes ->> public.search_words(t.m[1]), t.m[1]), '' order by t.pos) into result
    from regexp_matches(q, '([[:alnum:]]+|[^[:alnum:]]+)', 'g') with ordinality t(m, pos);
  return result;
end;
$$;

-- The search ----------------------------------------------------------------------------------------
create or replace function public.search_sources(
  query_text      text,
  firmware        numeric default null,
  result_limit    int default 10,
  source_kinds    text[] default null,
  published_after timestamptz default null,
  statuses        public.content_status[] default null,
  repo            text default null,
  channel         text default null
)
returns table (
  chunk_id         uuid,
  document_id      uuid,
  content          text,
  title            text,
  source_url       text,
  source_kind      public.source_kind,
  published_at     timestamptz,
  last_verified_at timestamptz,
  firmware_min     numeric,
  firmware_max     numeric,
  firmware_source  text,
  status           public.content_status,
  firmware_match   boolean,
  score            double precision,
  text_rank        int,
  vector_rank      int,
  decay            double precision,
  start_seconds    int,
  channel_id       text,
  corrected_query  text
)
language plpgsql
stable
security invoker
set search_path = ''
-- A generic plan (chosen by PostgreSQL after five calls on a connection) does not know which words are
-- searched and takes 2 s instead of 60 ms. PostgREST reuses connections.
set plan_cache_mode = 'force_custom_plan'
as $$
#variable_conflict use_column
declare
  s         public.search_settings%rowtype;
  lim       int := least(50, greatest(1, coalesce(result_limit, 10)));
  pass      int;
  apply_fw  boolean;
  c_ids     int[];
  c_words   text[];
  c_terms   tsquery[];
  fw_concepts int[];
  total     int;
  n_chunks  double precision;
  corrected text;
  -- source kind filter
  kinds_on  boolean := coalesce(cardinality(source_kinds), 0) > 0;
  w_readme  boolean := 'readme' = any (coalesce(source_kinds, '{}'));
  w_release boolean := 'release' = any (coalesce(source_kinds, '{}'));
  w_video   boolean := 'video' = any (coalesce(source_kinds, '{}'));
  w_trans   boolean := 'transcripcion' = any (coalesce(source_kinds, '{}'));
  w_manual  boolean := 'manual' = any (coalesce(source_kinds, '{}'));
  -- status filter (deprecated never enters)
  sts       public.content_status[] :=
    coalesce(nullif(statuses, '{}'), array['active', 'warning']::public.content_status[]);
  -- repo prefix, LIKE-escaped
  repo_like text := case when nullif(btrim(repo), '') is null then null
    else replace(replace(replace(lower(btrim(repo)), '\', '\\'), '%', '\%'), '_', '\_') || ':%' end;
  chan      text := nullif(btrim(channel), '');
  chan_docs uuid[];
  -- projects named in the question (D10)
  named_keys text[];
  -- projects of which only the first word was written ("kstuff" of kstuff-ng)
  led_keys text[];
  natural_order boolean;
  -- tiers are added to the score, far above any relevance, so that ordering by score keeps them
  tier_step constant double precision := 10000;
begin
  if chan is not null then
    chan_docs := public.channel_document_ids(chan);
  end if;
  select * into s from public.search_settings where id = 1;
  select count(*) into n_chunks from public.chunk_search;

  corrected := public.search_correct(query_text, s.max_query_terms, s.name_similarity);
  select array_agg(k.concept), array_agg(k.word), array_agg(k.term), count(distinct k.concept)
    into c_ids, c_words, c_terms, total
    from public.search_concepts(coalesce(corrected, query_text), s.max_query_terms) k;
  if total = 0 then
    return;
  end if;
  select coalesce(array_agg(distinct k.key), '{}') into named_keys
    from public.search_named(coalesce(corrected, query_text)) m
   cross join lateral unnest(m.repo_keys) k(key);
  select coalesce(array_agg(distinct array_to_string(ds.project, '')), '{}') into led_keys
    from unnest(c_words) u(word)
    join public.document_search ds
      on cardinality(ds.project) > 1
     and u.word = case when ds.project[1] in ('ps4', 'ps5') then ds.project[2] else ds.project[1] end
   where length(u.word) >= 4 and u.word <> all (public.search_general_words());
  natural_order := s.question_natural_order
    and (public.search_is_question(query_text) or cardinality(led_keys) > 0
         or public.search_is_broad(coalesce(corrected, query_text)));
  if natural_order then
    named_keys := named_keys || led_keys;
  end if;
  select coalesce(array_agg(u.concept), '{}') into fw_concepts
    from unnest(c_ids, c_words) u(concept, word)
   where u.word ~ '^([3-9]|[1-9][0-9])\.[0-9]{2}$';

  for pass in 1..2 loop
    exit when pass = 2 and firmware is null;
    apply_fw := firmware is not null and pass = 1;

    return query
    with terms as (
      select u.concept, u.term from unnest(c_ids, c_terms) u(concept, term)
    ),
    hits as materialized (
      -- ts_rank of one lexeme goes from 0.0608 (once) to about 0.1 (many times).
      -- LATERAL so that each variant uses the GIN index.
      select t.concept, m.chunk_id as id, max(m.rank) / 0.0607927 as tf
        from terms t
        cross join lateral (
          select cs.chunk_id, ts_rank(cs.tsv, t.term) as rank
            from public.chunk_search cs
           where cs.tsv @@ t.term
          offset 0) m
       group by t.concept, m.chunk_id
    ),
    rarity as (
      select h.concept,
             ln(1 + (n_chunks - count(*) + 0.5) / (count(*) + 0.5))
               * case when h.concept = any (fw_concepts) then s.firmware_term_weight else 1 end as idf
        from hits h group by h.concept
    ),
    total_rarity as (
      -- the firmware number is a filter, not a subject
      select sum(y.idf) as idf from rarity y where y.concept <> all (fw_concepts)
    ),
    in_head as materialized (
      -- The concepts that the title or project name of each document has.
      select ds.document_id, array_agg(t.concept) as concepts
        from terms t
        cross join lateral (
          select x.document_id from public.document_search x where x.head @@ t.term offset 0) ds
       group by ds.document_id
    ),
    matched as materialized (
      select h.id,
             sum(y.idf * (h.tf + case when h.concept = any (ih.concepts) then s.title_weight else 0 end))
               * (1 - s.coverage_weight + s.coverage_weight * count(*) / total) as relevance,
             -- share of the subject (by rarity) that this fragment has; a word that is also in the title
             -- or project name counts twice
             coalesce(sum(y.idf * case when h.concept = any (fw_concepts) then 0
                                       when h.concept = any (ih.concepts) then 2 else 1 end)
                      / nullif(min(z.idf), 0), 1) as share
        from hits h
        join rarity y on y.concept = h.concept
        cross join total_rarity z
        join public.chunks c on c.id = h.id
        left join in_head ih on ih.document_id = c.document_id
       group by h.id
    ),
    scored as (
      select c.id as chunk_id, c.document_id, d.source_kind, c.published_at, m.relevance, m.share,
             lower(split_part(d.external_id, ':', 1)) as repo_id,
             (d.source_kind = 'github'
              and regexp_replace(lower(split_part(split_part(d.external_id, ':', 1), '/', 2)), '[^a-z0-9]', '', 'g')
                  = any (named_keys)) as named,
             greatest(s.decay_floor::float8,
                      power(0.5::float8,
                            greatest(0, extract(epoch from now() - c.published_at) / 86400)
                            / s.decay_half_life_days::float8)) as decay,
             case
               when d.source_kind = 'github'
                    and d.source_url ~* '^https://github\.com/[^/?#]+/[^/?#]+/releases([/?#]|$)'
                 then lower(substring(d.source_url from '(?i)^https://github\.com/([^/?#]+/[^/?#]+)/'))
                      || '#releases'
               else d.source_url
             end as source_key  -- a video and its transcript share the URL, so they share the key
        -- The planner cannot estimate how many chunks a word matches: the OFFSET 0 fences keep it
        -- from starting at the filtered documents and rescanning the matches for each one (2 s).
        from matched m
        cross join lateral (select * from public.chunks x where x.id = m.id offset 0) c
        cross join lateral (
          select x.id, x.source_kind, x.source_url, x.external_id
            from public.documents x where x.id = c.document_id offset 0) d
       where c.status <> 'deprecated'
         and c.status = any (sts)
         and (s.transcripts_enabled or d.source_kind <> 'youtube_transcript')
         and (not apply_fw or public.is_valid_for_firmware(firmware, c.firmware_min, c.firmware_max))
         and (published_after is null or c.published_at >= published_after)
         and (not kinds_on or (
                  (w_readme  and d.source_kind = 'github' and d.external_id like '%:readme')
               or (w_release and d.source_kind = 'github' and d.external_id like '%:release:%')
               or (w_video   and d.source_kind = 'youtube')
               or (w_trans   and d.source_kind = 'youtube_transcript')
               or (w_manual  and d.source_kind = 'manual')))
         and (repo_like is null or (d.source_kind = 'github' and lower(d.external_id) like repo_like))
         and (chan is null or d.id = any (chan_docs))
    ),
    per_doc as (
      select sc.*, sc.relevance * sc.decay as score,
             row_number() over (partition by sc.document_id
                                order by sc.relevance desc, sc.chunk_id) as doc_pos,
             max(sc.relevance) over (partition by sc.source_key) as source_best,
             max(sc.relevance) over () as top,
             max(sc.relevance * sc.decay) filter (where sc.source_kind <> 'github') over () as best_video
        from scored sc
    ),
    relevant as (
      select p.*,
             max(p.score) over (partition by p.source_key) as source_score,
             max(p.share) over (partition by p.source_key) as source_share,
             bool_or(p.named) over (partition by p.source_key) as source_named
        from per_doc p
       where p.doc_pos <= s.max_chunks_per_doc
         -- the named project stays, however much the rest of the question matches elsewhere
         and (p.relevance >= s.min_relevance_ratio * p.top or (p.named and p.doc_pos = 1))
         -- A video's description and its transcript are one source: the best fragment of each stays,
         -- however far one is from the other (the card needs the description and the minutes).
         and (p.relevance >= s.source_relevance_ratio * p.source_best
              or (p.doc_pos = 1 and p.source_kind in ('youtube', 'youtube_transcript')))
    ),
    per_source as (
      -- The best fragment, then one per document (releases from the newest: the web's card leads with
      -- the newest; a video's other half), then second fragments.
      select v.*,
             row_number() over (partition by v.source_key
                                order by v.doc_pos, (v.score = v.source_score) desc,
                                         v.published_at desc, v.score desc, v.chunk_id) as source_pos
        from relevant v
    ),
    -- D10: 3 the named project, 2 repositories that really fit, 1 videos and the rest, 0 other
    -- repositories.
    firsts as (
      select p.source_key, p.source_score, p.source_named, p.source_kind, p.repo_id,
             -- README and releases are one repository: if one fits, both do
             max(p.source_score) over (partition by p.repo_id) as repo_score,
             max(p.source_share) over (partition by p.repo_id) as repo_share
        from per_source p
       where p.source_pos = 1
    ),
    video_bar as (
      -- what a repository is compared with: the mean of the best videos (one outlier does not count)
      select coalesce(avg(v.source_score), 0) as score
        from (select f.source_score from firsts f
               where f.source_kind in ('youtube', 'youtube_transcript')
               order by f.source_score desc
               limit greatest(1, s.min_video_sources)) v
    ),
    judged as (
      select f.*,
             (f.source_kind = 'github' and not f.source_named
              and f.repo_score >= s.repo_fit_ratio * b.score and f.repo_share >= s.repo_fit_share) as fits
        from firsts f
       cross join video_bar b
    ),
    tiered as (
      select j.source_key, j.source_score,
             case
               when j.source_named then 3
               when natural_order then 0
               when j.source_kind <> 'github' then 1
               when j.fits and row_number() over (partition by j.fits
                                                  order by j.source_score desc, j.source_key)
                               <= s.max_repo_sources_first then 2
               else 0
             end as tier,
             j.source_kind in ('youtube', 'youtube_transcript') as is_video
        from judged j
    ),
    top_sources as (
      -- Who gets in (the order is by tier, in the score): the best videos keep their place, and a
      -- repository that does not go first still competes with the other videos on its score.
      select v.source_key, v.tier
        from (select t.*, row_number() over (partition by t.is_video
                                             order by t.source_score desc, t.source_key) as kind_pos
                from tiered t) v
       order by (v.tier = 3) desc, (not natural_order and v.is_video and v.kind_pos <= s.min_video_sources) desc,
                (v.tier = 2) desc, v.source_score desc, v.source_key
       limit lim
    ),
    chosen as (
      select p.*, p.score + t.tier * tier_step as ranked,
             row_number() over (order by p.score + t.tier * tier_step desc, p.chunk_id)::int as rnk
        from per_source p
        join top_sources t on t.source_key = p.source_key
       where p.source_pos <= s.max_chunks_per_source
    )
    select c.id, c.document_id, c.content, d.title, d.source_url, d.source_kind,
           c.published_at, c.last_verified_at, c.firmware_min, c.firmware_max,
           d.firmware_source, c.status,
           (firmware is null or apply_fw),
           x.ranked, x.rnk, null::int, x.decay, c.start_seconds,
           public.document_channel_id(c.document_id),
           corrected
      from chosen x
      join public.chunks c on c.id = x.chunk_id
      join public.documents d on d.id = c.document_id
     order by x.rnk;

    if found then
      return;
    end if;
  end loop;
  return;
end;
$$;

revoke execute on function public.search_general_words() from public;
revoke execute on function public.search_is_question(text) from public;
revoke execute on function public.search_is_broad(text) from public;
grant execute on function public.search_general_words() to anon, authenticated;
grant execute on function public.search_is_question(text) to anon, authenticated;
grant execute on function public.search_is_broad(text) to anon, authenticated;
revoke execute on function public.search_parts(text) from public;
revoke execute on function public.search_named(text) from public;
grant execute on function public.search_parts(text) to anon, authenticated;
grant execute on function public.search_named(text) to anon, authenticated;
