-- SPEC015 / T1 — search filters in the database, applied BEFORE scoring (like the firmware filter).
--
-- New function public.search_chunks_filtered(...) with the same output as search_chunks plus five
-- optional filters. It is a NEW NAME and not an overload on purpose: an overload whose extra
-- parameters all have defaults makes a 4-argument call (PostgREST RPC with named args) ambiguous.
-- search_chunks(text, vector, numeric, int) keeps its signature and return type and now delegates
-- (no filters = same behaviour as before: not deprecated, transcripts switch respected).
--
-- Filters (all optional; NULL or empty array = no filter):
--   source_kinds    web values: readme | release (github, by external_id), video (youtube),
--                   transcripcion (youtube_transcript), manual. 'catalogo' has no documents in the
--                   index (catalog apps live in catalog_apps), so it matches nothing; unknown values
--                   match nothing too.
--   published_after chunks published at or after this instant.
--   statuses        default {active, warning}; 'deprecated' never enters, even if requested.
--   repo            'owner/repo' (case-insensitive): documents whose external_id starts with it + ':'
--                   (README and releases).
--   channel         YouTube channel_id: videos and transcripts whose raw->>'channelId' matches
--                   (resolved by the definer helper channel_document_ids).

-- Cheap cuts for the two document-level filters.
create index if not exists documents_github_repo_idx
  on public.documents (lower(external_id) text_pattern_ops)
  where source_kind = 'github';

create index if not exists documents_youtube_channel_idx
  on public.documents ((raw ->> 'channelId'))
  where source_kind in ('youtube', 'youtube_transcript');

-- documents.raw is not readable by anon/authenticated (column grants), so the channel lookup goes
-- through a definer function that only returns ids of public video documents.
create function public.channel_document_ids(p_channel text)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(d.id), '{}')
    from public.documents d
   where d.source_kind in ('youtube', 'youtube_transcript')
     and d.raw ->> 'channelId' = p_channel;
$$;
revoke execute on function public.channel_document_ids(text) from public;
grant execute on function public.channel_document_ids(text) to anon, authenticated;

create function public.search_chunks_filtered(
  query_text      text,
  query_embedding extensions.vector(768),
  firmware        numeric,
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
  start_seconds    int
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  s         public.search_settings%rowtype;
  model     text;
  lim       int := least(50, greatest(1, coalesce(result_limit, 10)));
  tsq       tsquery := websearch_to_tsquery('simple', coalesce(query_text, ''));
  pass      int;
  apply_fw  boolean;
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
  select e.model into model from public.embedding_index e where e.id = 1;

  for pass in 1..2 loop
    if pass = 2 and firmware is null then
      exit;
    end if;
    apply_fw := firmware is not null and pass = 1;

    return query
    with t as (
      select c.id, row_number() over (order by ts_rank_cd(c.fts, tsq) desc, c.id)::int as rnk
        from public.chunks c
        join public.documents d on d.id = c.document_id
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
         and c.fts @@ tsq
       order by ts_rank_cd(c.fts, tsq) desc, c.id
       limit 50
    ),
    v as (
      select c.id,
             row_number() over (order by c.embedding operator(extensions.<=>) query_embedding, c.id)::int as rnk
        from public.chunks c
        join public.documents d on d.id = c.document_id
       where query_embedding is not null
         and (s.transcripts_enabled or d.source_kind <> 'youtube_transcript')
         and c.embedding is not null
         and c.embedding_model = model
         and c.status <> 'deprecated'
         and c.status = any (sts)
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
       order by c.embedding operator(extensions.<=>) query_embedding, c.id
       limit 50
    ),
    fused as (
      select coalesce(t.id, v.id) as id,
             t.rnk as text_rank,
             v.rnk as vector_rank,
             (case when t.rnk is null then 0 else s.w_text   / (s.rrf_k + t.rnk) end
            + case when v.rnk is null then 0 else s.w_vector / (s.rrf_k + v.rnk) end)::float8 as rrf
        from t full join v on v.id = t.id
    ),
    scored as (
      select c.id as chunk_id, c.document_id, c.content, d.title, d.source_url, d.source_kind,
             c.published_at, c.last_verified_at, c.firmware_min, c.firmware_max,
             d.firmware_source, c.status,
             (firmware is null or apply_fw) as firmware_match,
             f.text_rank, f.vector_rank,
             greatest(s.decay_floor::float8,
                      power(0.5::float8,
                            greatest(0, extract(epoch from now() - c.published_at) / 86400)
                            / s.decay_half_life_days::float8)) as decay,
             f.rrf, c.start_seconds
        from fused f
        join public.chunks c on c.id = f.id
        join public.documents d on d.id = c.document_id
    ),
    ranked as (
      select sc.*, sc.rrf * sc.decay as score,
             row_number() over (partition by sc.document_id order by sc.rrf * sc.decay desc, sc.chunk_id) as doc_pos
        from scored sc
    )
    select r.chunk_id, r.document_id, r.content, r.title, r.source_url, r.source_kind,
           r.published_at, r.last_verified_at, r.firmware_min, r.firmware_max,
           r.firmware_source, r.status, r.firmware_match, r.score, r.text_rank, r.vector_rank, r.decay,
           r.start_seconds
      from ranked r
     where r.doc_pos <= s.max_chunks_per_doc
     order by r.score desc, r.chunk_id
     limit lim;

    if found then
      return;
    end if;
  end loop;
  return;
end;
$$;

revoke execute on function public.search_chunks_filtered(
  text, extensions.vector, numeric, int, text[], timestamptz, public.content_status[], text, text) from public;
grant execute on function public.search_chunks_filtered(
  text, extensions.vector, numeric, int, text[], timestamptz, public.content_status[], text, text)
  to anon, authenticated;

-- The 4-argument function (used by the deployed web) delegates; same signature, same return type.
create or replace function public.search_chunks(
  query_text      text,
  query_embedding extensions.vector(768),
  firmware        numeric,
  result_limit    int default 10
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
  start_seconds    int
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from public.search_chunks_filtered(query_text, query_embedding, firmware, result_limit);
$$;
