-- SPEC009 / T11c — Joining words into a name never leaves the page almost empty (D9, D10, CA14, RNF1).
--
-- "relapse exploit" is one term since 000500, so only what has the whole name counted: one card in
-- production. Now, when a name of two or more words leaves cards unused, the same search is run with
-- those words apart and its other sources complete the page, below everything that has the name.
--
-- Additive: search_sources keeps signature, columns and grants. The function of 000500 is renamed to
-- search_sources_once, unchanged, and search_sources calls it once or twice.

alter function public.search_sources(
  text, numeric, int, text[], timestamptz, public.content_status[], text, text)
  rename to search_sources_once;

-- The query with a stop word ("y") between the words of each name of two or more words, so that they
-- are searched one by one; NULL when there is no such name.
create function public.search_loose(query_text text)
returns text
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  before text := ' ' || public.search_words(left(coalesce(query_text, ''), 500)) || ' ';
  after  text := before;
  r      record;
begin
  for r in select m.words from public.search_named(query_text) m where cardinality(m.words) > 1 loop
    after := replace(after, ' ' || array_to_string(r.words, ' ') || ' ',
                     ' ' || array_to_string(r.words, ' y ') || ' ');
  end loop;
  return case when after <> before then btrim(after) end;
end;
$$;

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
set plan_cache_mode = 'force_custom_plan'
as $$
#variable_conflict use_column
declare
  lim int := least(50, greatest(1, coalesce(result_limit, 10)));
begin
  return query
  with named as materialized (
    select o.*,
           -- one source as the web groups them: the releases of a repository, or a URL
           coalesce(lower(substring(o.source_url from '(?i)^https://github\.com/([^/?#]+/[^/?#]+)/releases'))
                    || '#releases', o.source_url) as source_key
      from public.search_sources_once(query_text, firmware, result_limit, source_kinds, published_after,
                                      statuses, repo, channel) o
  ),
  info as (
    select count(distinct n.source_key)::int as sources, count(*)::int as fragments,
           min(n.score) as lowest, bool_or(n.firmware_match) as fw_match, max(n.corrected_query) as corrected
      from named n
  ),
  again as materialized (
    select public.search_loose(coalesce(i.corrected, query_text)) as q
      from info i
     where i.sources < lim
       -- one repository has two cards at most: with results there, a second search adds nothing
       and (nullif(btrim(repo), '') is null or i.sources = 0)
  ),
  extra as (
    select o.*,
           coalesce(lower(substring(o.source_url from '(?i)^https://github\.com/([^/?#]+/[^/?#]+)/releases'))
                    || '#releases', o.source_url) as source_key
      from again a
     cross join lateral public.search_sources_once(a.q, firmware, result_limit, source_kinds, published_after,
                                                   statuses, repo, channel) o
     where a.q is not null
  ),
  fresh as (
    select e.*, max(e.score) over (partition by e.source_key) as source_score
      from extra e
     cross join info i
     where e.source_key not in (select n.source_key from named n)
       -- results for another firmware never join results for the one asked
       and (e.firmware_match or i.fw_match is not true)
  ),
  added as (
    select f.*, dense_rank() over (order by f.source_score desc, f.source_key) as place,
           max(f.score) over () as highest
      from fresh f
  )
  select x.chunk_id, x.document_id, x.content, x.title, x.source_url, x.source_kind, x.published_at,
         x.last_verified_at, x.firmware_min, x.firmware_max, x.firmware_source, x.status, x.firmware_match,
         x.score, x.text_rank, x.vector_rank, x.decay, x.start_seconds, x.channel_id, x.corrected_query
    from (
      select n.chunk_id, n.document_id, n.content, n.title, n.source_url, n.source_kind, n.published_at,
             n.last_verified_at, n.firmware_min, n.firmware_max, n.firmware_source, n.status,
             n.firmware_match, n.score, n.text_rank, n.vector_rank, n.decay, n.start_seconds, n.channel_id,
             n.corrected_query
        from named n
      union all
      -- their scores are squeezed below the lowest one with the name, keeping their order
      select a.chunk_id, a.document_id, a.content, a.title, a.source_url, a.source_kind, a.published_at,
             a.last_verified_at, a.firmware_min, a.firmware_max, a.firmware_source, a.status,
             a.firmware_match,
             coalesce(i.lowest * a.score / (a.highest + 1), a.score),
             i.fragments + (row_number() over (order by a.score desc, a.text_rank))::int,
             a.vector_rank, a.decay, a.start_seconds, a.channel_id, coalesce(i.corrected, a.corrected_query)
        from added a
       cross join info i
       where a.place <= lim - i.sources
    ) x
   order by x.text_rank;
end;
$$;

revoke execute on function public.search_loose(text) from public;
revoke execute on function public.search_sources(
  text, numeric, int, text[], timestamptz, public.content_status[], text, text) from public;
grant execute on function public.search_loose(text) to anon, authenticated;
grant execute on function public.search_sources(
  text, numeric, int, text[], timestamptz, public.content_status[], text, text) to anon, authenticated;
