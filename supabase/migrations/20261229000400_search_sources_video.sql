-- SPEC009 / T3b — search_sources: a video and its transcript count as one source (D4, RF4, CA13).
--
-- Same signature, columns and grants (create or replace). The only changes: the source key of a
-- transcript is its video's URL, and source_relevance_ratio never removes the best fragment of the
-- video's description or of its transcript. Both still obey min_relevance_ratio, max_chunks_per_doc
-- and max_chunks_per_source; the score of the source is that of its best fragment, not a sum.
-- The published web does not call this function yet.

-- Same columns as search_chunks_filtered (vector_rank always NULL) plus corrected_query.
-- result_limit counts distinct SOURCES, grouped as apps/web/src/lib/search-groups.ts does: the releases
-- of a repository are one source, and so are a video and its transcript.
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
             max(sc.relevance) over () as top
        from scored sc
    ),
    relevant as (
      select p.*,
             max(p.score) over (partition by p.source_key) as source_score
        from per_doc p
       where p.doc_pos <= s.max_chunks_per_doc
         and p.relevance >= s.min_relevance_ratio * p.top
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
