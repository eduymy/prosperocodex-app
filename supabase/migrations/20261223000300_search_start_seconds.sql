-- SPEC008 / T3 — search_chunks also returns start_seconds (last column) and skips transcript
-- chunks when search_settings.transcripts_enabled is false. Same signature; the return type
-- changes, hence drop + create. The rest of the logic is the SPEC007 one, unchanged.

drop function if exists public.search_chunks(text, extensions.vector, numeric, int);

create function public.search_chunks(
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
begin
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
         and (s.transcripts_enabled or d.source_kind <> 'youtube_transcript')
         and (not apply_fw or public.is_valid_for_firmware(firmware, c.firmware_min, c.firmware_max))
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
         and (not apply_fw or public.is_valid_for_firmware(firmware, c.firmware_min, c.firmware_max))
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

revoke execute on function public.search_chunks(text, extensions.vector, numeric, int) from public;
grant execute on function public.search_chunks(text, extensions.vector, numeric, int) to anon, authenticated;
