import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_TAGS } from "./cache-tags";
import { searchText } from "./firmware-detection";
import {
  buildFilteredSearchArgs,
  coarsenFilters,
  DEFAULT_STALE_DAYS,
  noSearchFilters,
  sortResults,
  type ParsedSearchFilters,
  type SearchParams,
  type SearchRow,
} from "./search";
import { getSupabase } from "./supabase";

export type SearchData =
  | {
      ok: true;
      rows: SearchRow[];
      /** What was searched instead of the question, when a mistyped name was corrected. */
      corrected: string | null;
      staleDays: number;
      applied: ParsedSearchFilters["applied"];
      warnings: string[];
    }
  | { ok: false };

/**
 * SPEC009 / RF8, SPEC015 — Word search without AI through `public.search_sources` with the anon client:
 * no external call per search. `parsed` is the result of `parseSearchFilters` (omitted = no filters).
 * The cache key is the params plus the parsed filters (order included, `publishedAfter` rounded to the
 * hour). The search settings tag (`search`) is shared with the admin panel. DB failures are returned,
 * not thrown.
 */
export async function getSearchData(params: SearchParams, parsed?: ParsedSearchFilters): Promise<SearchData> {
  return getSearchDataCached(params, coarsenFilters(parsed ?? noSearchFilters(new Date())));
}

/**
 * Runs a read again when it fails: after some idle time the free database answers the first search near the
 * statement timeout (3 s), and the second one finds the data in memory. The question is never logged.
 */
async function withRetry<T extends { error: { code?: string; message: string } | null }>(
  name: string,
  read: () => PromiseLike<T>,
): Promise<T> {
  const first = await read();
  if (!first.error) return first;
  console.error(`${name} failed, retrying: ${first.error.code ?? ""} ${first.error.message}`);
  const second = await read();
  if (second.error) console.error(`${name} failed: ${second.error.code ?? ""} ${second.error.message}`);
  return second;
}

async function getSearchDataCached(params: SearchParams, parsed: ParsedSearchFilters): Promise<SearchData> {
  "use cache";
  cacheTag(CACHE_TAGS.search);
  try {
    const supabase = getSupabase();
    const [rpc, settings] = await Promise.all([
      withRetry("search_sources", () => supabase.rpc("search_sources", buildFilteredSearchArgs(params, parsed.filters))),
      withRetry("search_settings", () =>
        supabase.from("search_settings").select("stale_warning_days, max_query_terms, name_similarity").limit(1).maybeSingle(),
      ),
    ]);
    if (rpc.error || settings.error) throw new Error("search query failed");
    const rows = (rpc.data ?? []) as SearchRow[];
    let corrected = rows[0]?.corrected_query ?? null;
    if (rows.length === 0 && settings.data) {
      // The correction travels in the rows: without any, it has to be asked for.
      const correction = await supabase.rpc("search_correct", {
        query_text: searchText(params.q),
        max_terms: settings.data.max_query_terms,
        min_similarity: settings.data.name_similarity,
      });
      if (correction.error) throw new Error("search query failed");
      corrected = correction.data as string | null;
    }
    cacheLife("minutes");
    return {
      ok: true,
      rows: sortResults(rows, parsed.filters.order),
      corrected,
      staleDays: settings.data?.stale_warning_days ?? DEFAULT_STALE_DAYS,
      applied: parsed.applied,
      warnings: parsed.warnings,
    };
  } catch {
    cacheLife("seconds");
    return { ok: false };
  }
}
