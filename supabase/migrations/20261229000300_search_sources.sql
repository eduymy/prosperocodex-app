-- SPEC009 / T2 — Word search without AI: public.search_sources (RF8, D4, D6, RNF1, RNF2; CA11).
--
-- Additive only. search_chunks and search_chunks_filtered (used by the deployed web) are untouched.
--   * Extensions unaccent and pg_trgm (schema extensions).
--   * chunk_search / document_search: side tables with accent-free tsvectors, kept by triggers.
--     Side tables instead of generated columns so that chunks (and its HNSW index) is not rewritten.
--   * search_synonyms: the bilingual scene vocabulary (changes go in new migrations).
--   * search_settings: new weights and limits with defaults (the panel does not edit them).
--
-- Ranking. The query becomes "concepts" (a word, its plural, its group of equivalences, or a hyphenated
-- name). Each concept weighs by rarity (BM25 idf over all indexed chunks), times a small term-frequency
-- factor, plus a bonus when the title or project name has it. The sum is scaled by the share of concepts
-- matched and by the age decay. A chunk needs at least one concept in its body.
--
-- A word found in no source is replaced, once and before searching, by a similar project name
-- (public.search_correct). Then: (1) for the firmware; (2) any firmware (firmware_match = false).

create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists fuzzystrmatch with schema extensions;

-- Normalization ----------------------------------------------------------------------------------
-- Lowercase, no accents, no URLs or HTML tags. Versions ("9.00", "1.0.0") stay as one word; every
-- other separator ("-", "_", "/", ...) splits. "v1.05" is "1.05".
create function public.search_words(t text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, ''))),
            'https?://[^[:space:]<>()"'']+|<[^<>]*>', ' ', 'g'),
          '[^a-z0-9.]+|\.(?![0-9])|(?<![0-9])\.', ' ', 'g'),
        '\mv(?=[0-9])', '', 'g'),
      ' +', ' ', 'g'));
$$;

-- Hyphenated or underscored names written together: "kstuff-ng" -> "kstuffng".
create function public.search_names(t text)
returns setof text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select distinct m[1]
    from regexp_matches(
           regexp_replace(
             lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, ''))),
             'https?://[^[:space:]<>()"'']+|<[^<>]*>', ' ', 'g'),
           '(?<![a-z0-9._-])([a-z0-9]+(?:[-_][a-z0-9]+)+)(?![a-z0-9_-])', 'g') as m
   where m[1] ~ '[a-z]';
$$;

create function public.search_vector(t text)
returns tsvector
language sql
immutable
parallel safe
set search_path = ''
as $$
  select to_tsvector('simple',
    public.search_words(t) || ' ' ||
    coalesce((select string_agg(regexp_replace(n, '[-_]', '', 'g'), ' ')
                from public.search_names(t) n), ''));
$$;

-- Words written with an inner capital ("etaHEN", "ShadowMount"): in this scene, project names. They
-- are the vocabulary, with titles, that a mistyped word is corrected to.
create function public.search_marks(t text)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(distinct lower(m[1])), '{}')
    from regexp_matches(
           regexp_replace(coalesce(t, ''), 'https?://[^[:space:]<>()"'']+|<[^<>]*>', ' ', 'g'),
           '\m([A-Za-z0-9]*[a-z][A-Z][A-Za-z0-9]*)\M', 'g') as m;
$$;

-- Title and project name of a document. The GitHub owner is left out: it is not the project.
create function public.search_head_vector(kind public.source_kind, title text, external_id text)
returns tsvector
language sql
immutable
parallel safe
set search_path = ''
as $$
  select public.search_vector(
    case when kind = 'github'
         then regexp_replace(coalesce(title, ''), '^[^/ ]+/| — README$', '', 'g')
              || ' ' || split_part(split_part(external_id, ':', 1), '/', 2)
         else coalesce(title, '')
    end);
$$;

-- Index tables ------------------------------------------------------------------------------------
create table public.chunk_search (
  chunk_id uuid primary key references public.chunks (id) on delete cascade,
  tsv      tsvector not null,
  names    text[] not null default '{}'
);
create table public.document_search (
  document_id uuid primary key references public.documents (id) on delete cascade,
  head        tsvector not null
);

create function public.chunk_search_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.chunk_search (chunk_id, tsv, names)
  values (new.id, public.search_vector(new.content), public.search_marks(new.content))
  on conflict (chunk_id) do update set tsv = excluded.tsv, names = excluded.names;
  return null;
end;
$$;

create function public.document_search_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.document_search (document_id, head)
  values (new.id, public.search_head_vector(new.source_kind, new.title, new.external_id))
  on conflict (document_id) do update set head = excluded.head
    where public.document_search.head is distinct from excluded.head;
  return null;
end;
$$;

revoke execute on function public.chunk_search_sync() from public, anon, authenticated;
revoke execute on function public.document_search_sync() from public, anon, authenticated;

create trigger chunks_search_sync
  after insert or update of content on public.chunks
  for each row execute function public.chunk_search_sync();
create trigger documents_search_sync
  after insert or update of title, external_id, source_kind on public.documents
  for each row execute function public.document_search_sync();

-- Backfill, then the indexes (faster than filling an indexed table).
insert into public.chunk_search (chunk_id, tsv, names)
select c.id, public.search_vector(c.content), public.search_marks(c.content) from public.chunks c
on conflict (chunk_id) do nothing;
insert into public.document_search (document_id, head)
select d.id, public.search_head_vector(d.source_kind, d.title, d.external_id) from public.documents d
on conflict (document_id) do nothing;

-- fastupdate off: with the pending list, searches were slow (0.6 s) from a big load until the next vacuum.
create index chunk_search_tsv_idx on public.chunk_search using gin (tsv) with (fastupdate = off);
create index document_search_head_idx on public.document_search using gin (head) with (fastupdate = off);
analyze public.chunk_search;
analyze public.document_search;

-- Vocabulary of equivalences -----------------------------------------------------------------------
-- One row per term, already normalized (see search_words). A trailing "*" matches by prefix; a term
-- with spaces is a phrase.
create table public.search_synonyms (
  concept text not null,
  term    text not null check (term ~ '^[a-z0-9.]+( [a-z0-9.]+)*\*?$'),
  primary key (concept, term)
);

insert into public.search_synonyms (concept, term)
select g.concept, t.term
  from (values
    ('install',    'instal*'),
    ('update',     'updat*,actualiz*,upgrad*'),
    ('backup',     'backup*,back up,respaldo*,copia de seguridad,copias de seguridad'),
    ('saves',      'save,saves,savedata,save data,saved games,partida,partidas,partidas guardadas,partida guardada'),
    ('offline',    'offline,sin internet,sin conexion,without internet,no internet'),
    ('error',      'error*,fail*,fallo*,crash*,panic*'),
    ('freeze',     'freez*,hang,hangs,frozen,cuelga,cuelgue,colgado,colgada,se cuelga,congela*'),
    ('load',       'load*,carga,cargar,cargando,cargador'),
    ('console',    'console*,consola*'),
    ('best',       'best,mejor,mejores'),
    ('server',     'server*,servidor*'),
    ('ftp',        'ftp*'),
    ('jailbreak',  'jailbreak*,jail break'),
    ('game',       'game,games,juego,juegos'),
    ('download',   'download*,descarg*'),
    ('controller', 'controller*,mando,mandos'),
    ('theme',      'theme,themes,tema,temas'),
    ('emulator',   'emulator*,emulador*'),
    ('store',      'store,tienda'),
    ('tool',       'tool,tools,herramienta*'),
    ('reboot',     'reboot*,restart*,reinici*'),
    ('cheat',      'cheat*,truco,trucos'),
    ('disc',       'disc,disco,discs,discos'),
    ('hen',        'hen,homebrew enabler'),
    ('guide',      'guide,guides,tutorial*,guia,guias')
  ) as g(concept, terms)
  cross join lateral unnest(string_to_array(g.terms, ',')) as t(term);

alter table public.chunk_search    enable row level security;
alter table public.document_search enable row level security;
alter table public.search_synonyms enable row level security;
revoke all on public.chunk_search, public.document_search, public.search_synonyms from anon, authenticated;
grant select on public.chunk_search, public.document_search, public.search_synonyms to anon, authenticated;
create policy chunk_search_read on public.chunk_search for select to anon, authenticated using (true);
create policy document_search_read on public.document_search for select to anon, authenticated using (true);
create policy search_synonyms_read on public.search_synonyms for select to anon, authenticated using (true);

-- Weights and limits (rule 4) ---------------------------------------------------------------------
alter table public.search_settings
  add column title_weight          numeric(4, 2) not null default 2.00
    constraint search_settings_title_weight_check check (title_weight >= 0),
  -- Weight of a firmware number written in the query ("9.00", "14.42"): the firmware is already a
  -- filter, and the literal number is rare enough to outweigh the words about the topic.
  add column firmware_term_weight  numeric(4, 2) not null default 0.40
    constraint search_settings_firmware_term_check check (firmware_term_weight between 0 and 1),
  -- 0: only the sum of rarities counts; 1: the score is proportional to the share of words matched.
  add column coverage_weight       numeric(4, 2) not null default 0.50
    constraint search_settings_coverage_weight_check check (coverage_weight between 0 and 1),
  add column max_chunks_per_source int not null default 6
    constraint search_settings_chunks_per_source_check check (max_chunks_per_source >= 1),
  -- A fragment below this share of the best result (or of the best of its own source) is dropped.
  add column min_relevance_ratio   numeric(4, 2) not null default 0.15
    constraint search_settings_min_relevance_check check (min_relevance_ratio between 0 and 1),
  add column source_relevance_ratio numeric(4, 2) not null default 0.50
    constraint search_settings_source_relevance_check check (source_relevance_ratio between 0 and 1),
  -- Trigram similarity for a correction. Two swapped letters or one letter of difference also count.
  add column name_similarity       numeric(4, 2) not null default 0.50
    constraint search_settings_name_similarity_check check (name_similarity between 0.1 and 1),
  add column max_query_terms       int not null default 16
    constraint search_settings_query_terms_check check (max_query_terms between 1 and 64);

-- Query -> concepts ---------------------------------------------------------------------------------
-- One row per (concept, tsquery variant). `word` is the single word the user wrote, when the concept
-- comes from one (used to look for a similar name).
create function public.search_concepts(query_text text, max_terms int)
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
begin
  rest := ' ' || public.search_words(q) || ' ';

  -- Hyphenated names: the joined form or the words in a row.
  for r in select s as name from public.search_names(q) s order by s loop
    exit when n >= max_terms;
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

-- Mistyped words -------------------------------------------------------------------------------------
-- The query with every word found in no source replaced by the most similar project name, or NULL if
-- nothing changes. Words that appear anywhere, words of the vocabulary of equivalences, numbers and
-- versions are never touched.
create function public.search_correct(query_text text, max_terms int, min_similarity numeric)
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
begin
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
    return null;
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
    return null;
  end if;

  -- Word by word over what was written, so accents and capitals do not matter and nothing the user
  -- typed is ever read as a pattern.
  select string_agg(coalesce(fixes ->> public.search_words(t.m[1]), t.m[1]), '' order by t.pos) into result
    from regexp_matches(q, '([[:alnum:]]+|[^[:alnum:]]+)', 'g') with ordinality t(m, pos);
  return result;
end;
$$;

-- The search ------------------------------------------------------------------------------------------
-- Same columns as search_chunks_filtered (vector_rank always NULL) plus corrected_query.
-- result_limit counts distinct SOURCES, grouped as apps/web/src/lib/search-groups.ts does: the releases
-- of a repository are one source, a video and its transcript are two.
create function public.search_sources(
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
               * (1 - s.coverage_weight + s.coverage_weight * count(*) / total) as relevance
        from hits h
        join rarity y on y.concept = h.concept
        join public.chunks c on c.id = h.id
        left join in_head ih on ih.document_id = c.document_id
       group by h.id
    ),
    scored as (
      select c.id as chunk_id, c.document_id, d.source_kind, c.published_at, m.relevance,
             greatest(s.decay_floor::float8,
                      power(0.5::float8,
                            greatest(0, extract(epoch from now() - c.published_at) / 86400)
                            / s.decay_half_life_days::float8)) as decay,
             case
               when d.source_kind = 'github'
                    and d.source_url ~* '^https://github\.com/[^/?#]+/[^/?#]+/releases([/?#]|$)'
                 then lower(substring(d.source_url from '(?i)^https://github\.com/([^/?#]+/[^/?#]+)/'))
                      || '#releases'
               when d.source_kind = 'youtube_transcript' then d.source_url || '#transcript'
               else d.source_url
             end as source_key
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
             max(sc.relevance) over () as top
        from scored sc
    ),
    relevant as (
      select p.*,
             max(p.score) over (partition by p.source_key) as source_score
        from per_doc p
       where p.doc_pos <= s.max_chunks_per_doc
         and p.relevance >= s.min_relevance_ratio * p.top
         and p.relevance >= s.source_relevance_ratio * p.source_best
    ),
    per_source as (
      -- The best fragment, then one per release from the newest (the web's card leads with the newest).
      select v.*,
             row_number() over (partition by v.source_key
                                order by (v.score = v.source_score) desc, v.doc_pos,
                                         v.published_at desc, v.score desc, v.chunk_id) as source_pos
        from relevant v
    ),
    top_sources as (
      select p.source_key from per_source p
       where p.source_pos = 1
       order by p.source_score desc, p.source_key
       limit lim
    ),
    chosen as (
      select p.*, row_number() over (order by p.score desc, p.chunk_id)::int as rnk
        from per_source p
        join top_sources t on t.source_key = p.source_key
       where p.source_pos <= s.max_chunks_per_source
    )
    select c.id, c.document_id, c.content, d.title, d.source_url, d.source_kind,
           c.published_at, c.last_verified_at, c.firmware_min, c.firmware_max,
           d.firmware_source, c.status,
           (firmware is null or apply_fw),
           x.score, x.rnk, null::int, x.decay, c.start_seconds,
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

revoke execute on function public.search_words(text) from public;
revoke execute on function public.search_names(text) from public;
revoke execute on function public.search_vector(text) from public;
revoke execute on function public.search_head_vector(public.source_kind, text, text) from public;
revoke execute on function public.search_concepts(text, int) from public;
revoke execute on function public.search_marks(text) from public;
revoke execute on function public.search_correct(text, int, numeric) from public;
revoke execute on function public.search_sources(
  text, numeric, int, text[], timestamptz, public.content_status[], text, text) from public;
grant execute on function public.search_words(text) to anon, authenticated;
grant execute on function public.search_names(text) to anon, authenticated;
grant execute on function public.search_concepts(text, int) to anon, authenticated;
grant execute on function public.search_correct(text, int, numeric) to anon, authenticated;
grant execute on function public.search_sources(
  text, numeric, int, text[], timestamptz, public.content_status[], text, text) to anon, authenticated;
