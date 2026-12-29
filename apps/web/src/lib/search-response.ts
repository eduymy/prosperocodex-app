import type { SearchData } from "./get-search";
import {
  buildSearchResponse,
  parseSearchFilters,
  parseSearchParams,
  type ParsedSearchFilters,
  type RawSearchFilters,
  type SearchParams,
  type SearchResponse,
} from "./search";

export type SearchApiResponse =
  | { status: 200; body: SearchResponse }
  | { status: 400 | 503; body: { error: string } };

/** SPEC007 / RF6 — Contract of GET /api/search, independent of Next for unit tests. */
export async function searchResponse(
  raw: { q: string | null; fw: string | null; limit: string | null; filters?: RawSearchFilters },
  load: (params: SearchParams, parsed: ParsedSearchFilters) => Promise<SearchData>,
  now: Date = new Date(),
  /** SPEC009: last published firmware. Only asked for without `fw`; a failure never breaks the search. */
  loadLatestFirmware: () => Promise<number | null> = async () => null,
): Promise<SearchApiResponse> {
  const parsed = parseSearchParams(raw.q, raw.fw, raw.limit);
  if (!parsed.ok) return { status: 400, body: { error: parsed.error } };

  // SPEC015: an invalid filter is ignored and reported in `warnings`, never a 400.
  const filters = parseSearchFilters(raw.filters ?? {}, now);
  const [data, latestFirmware] = await Promise.all([
    load(parsed.value, filters),
    parsed.value.fw === null ? loadLatestFirmware().catch(() => null) : null,
  ]);
  if (!data.ok) return { status: 503, body: { error: "búsqueda no disponible" } };

  return {
    status: 200,
    body: buildSearchResponse({
      params: parsed.value,
      rows: data.rows,
      corrected: data.corrected,
      staleDays: data.staleDays,
      now,
      order: filters.filters.order,
      applied: filters.applied,
      filterWarnings: filters.warnings,
      latestFirmware,
    }),
  };
}
