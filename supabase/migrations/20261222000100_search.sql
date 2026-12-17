-- SPEC007 / T1–T3 — Search index: schema, settings, hybrid search function and firmware_signals
-- without LLM-estimated ranges.
-- Backward compatible: only adds columns, tables, indexes, grants, policies and a function, and
-- replaces the firmware_signals view (same columns, same order) with an extra filter.

-- T1: columns and indexes -----------------------------------------------------------------------
alter table public.documents add column if not exists chunked_hash     text;
alter table public.documents add column if not exists llm_checked_hash text;
-- Neither column is granted to anon: they are internal worker bookkeeping.

alter table public.chunks add column if not exists embedding_model text;
alter table public.chunks add column if not exists fts tsvector
  generated always as (to_tsvector('simple', content)) stored;

create index if not exists chunks_fts_idx on public.chunks using gin (fts);
create index if not exists chunks_embedding_hnsw_idx
  on public.chunks using hnsw (embedding extensions.vector_cosine_ops);

-- T1: embedding_index (single row, written only by the workers) ----------------------------------
create table if not exists public.embedding_index (
  id         int primary key default 1 check (id = 1),
  model      text not null check (btrim(model) <> ''),
  dimension  int not null check (dimension > 0),
  updated_at timestamptz not null default now()
);

insert into public.embedding_index (id, model, dimension)
values (1, 'gemini-embedding-001', 768)
on conflict (id) do nothing;

alter table public.embedding_index enable row level security;
revoke all on public.embedding_index from anon, authenticated;
grant select on public.embedding_index to anon, authenticated;
drop policy if exists embedding_index_anon_read on public.embedding_index;
create policy embedding_index_anon_read on public.embedding_index for select to anon using (true);
drop policy if exists embedding_index_auth_read on public.embedding_index;
create policy embedding_index_auth_read on public.embedding_index for select to authenticated using (true);

-- T1: search_settings (single row, edited from the panel) ----------------------------------------
create table if not exists public.search_settings (
  id                             int primary key default 1 check (id = 1),
  w_text                         numeric(4, 2) not null default 0.50 check (w_text >= 0),
  w_vector                       numeric(4, 2) not null default 0.50 check (w_vector >= 0),
  rrf_k                          int not null default 60 check (rrf_k > 0),
  decay_half_life_days           numeric(6, 2) not null default 180 check (decay_half_life_days > 0),
  decay_floor                    numeric(4, 2) not null default 0.30 check (decay_floor between 0 and 1),
  stale_warning_days             int not null default 180 check (stale_warning_days > 0),
  max_chunks_per_doc             int not null default 2 check (max_chunks_per_doc >= 1),
  chunk_max_tokens               int not null default 400 check (chunk_max_tokens > 0),
  chunk_overlap_tokens           int not null default 60 check (chunk_overlap_tokens >= 0),
  index_max_calls_per_run        int not null default 50 check (index_max_calls_per_run > 0),
  llm_firmware_max_calls_per_run int not null default 20 check (llm_firmware_max_calls_per_run >= 0),
  constraint search_settings_weights_sum check (w_text + w_vector = 1),
  constraint search_settings_overlap_lt_max check (chunk_overlap_tokens < chunk_max_tokens)
);

insert into public.search_settings (id) values (1) on conflict (id) do nothing;

alter table public.search_settings enable row level security;
revoke all on public.search_settings from anon, authenticated;
grant select on public.search_settings to anon, authenticated;
grant update (w_text, w_vector, rrf_k, decay_half_life_days, decay_floor, stale_warning_days,
              max_chunks_per_doc, chunk_max_tokens, chunk_overlap_tokens,
              index_max_calls_per_run, llm_firmware_max_calls_per_run)
  on public.search_settings to authenticated;

drop policy if exists search_settings_anon_read on public.search_settings;
create policy search_settings_anon_read on public.search_settings for select to anon using (true);
drop policy if exists search_settings_admin_select on public.search_settings;
create policy search_settings_admin_select on public.search_settings for select to authenticated using (true);
drop policy if exists search_settings_admin_update on public.search_settings;
create policy search_settings_admin_update on public.search_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop trigger if exists search_settings_admin_audit on public.search_settings;
create trigger search_settings_admin_audit after insert or update or delete on public.search_settings
  for each row execute function public.admin_audit_trigger('id');

-- Reads for the authenticated role. search_chunks is security invoker, so the caller needs the
-- same public data anon already reads (chunks and the public columns of documents).
grant select on public.chunks to authenticated;
drop policy if exists chunks_auth_read on public.chunks;
create policy chunks_auth_read on public.chunks for select to authenticated using (true);
-- Also needed by the firmware_signals view for authenticated users (see below).
grant select (firmware_source) on public.documents to authenticated;

-- T2: hybrid search -------------------------------------------------------------------------------
-- Candidates: chunks not deprecated. Two rankings (full text with ts_rank_cd, cosine similarity
-- only over vectors of the current embedding model), fused with RRF and multiplied by a time
-- decay with a floor. The firmware filter runs before scoring; if it leaves nothing, the best
-- chunks of any firmware come back with firmware_match = false.
-- text_rank / vector_rank are the 1-based positions in each ranking (NULL when absent).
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
  decay            double precision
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
       where c.status <> 'deprecated'
         and (not apply_fw or public.is_valid_for_firmware(firmware, c.firmware_min, c.firmware_max))
         and c.fts @@ tsq
       order by ts_rank_cd(c.fts, tsq) desc, c.id
       limit 50
    ),
    v as (
      select c.id,
             row_number() over (order by c.embedding operator(extensions.<=>) query_embedding, c.id)::int as rnk
        from public.chunks c
       where query_embedding is not null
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
             f.rrf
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
           r.firmware_source, r.status, r.firmware_match, r.score, r.text_rank, r.vector_rank, r.decay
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

-- T3: LLM-estimated ranges never raise signals (SPEC007 D8) --------------------------------------
-- Same columns and order as 20261221000100_firmware_admin.sql, plus the llm exclusion.
create or replace view public.firmware_signals with (security_invoker = true) as
select
  c.id             as entry_id,
  c.repo_full_name as repo,
  d.title,
  d.source_url,
  d.published_at,
  d.firmware_min,
  d.firmware_max
from public.firmware_compat c
join public.documents d
  on d.source_kind = 'github'
 and split_part(d.external_id, ':', 1) = lower(c.repo_full_name)
 and split_part(d.external_id, ':', 2) = 'release'
where c.repo_full_name is not null
  and (d.firmware_min is not null or d.firmware_max is not null)
  and d.firmware_source is distinct from 'llm'
  and d.published_at > c.verified_at::timestamptz
  and (d.firmware_min is distinct from c.firmware_min
       or d.firmware_max is distinct from c.firmware_max)
  and not public.firmware_signal_dismissed(c.id, d.source_url);
