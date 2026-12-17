import type { SearchData } from "./get-search";
import { buildSearchResponse, parseSearchParams, type SearchParams, type SearchResponse } from "./search";

export type SearchApiResponse =
  | { status: 200; body: SearchResponse }
  | { status: 400 | 503; body: { error: string } };

/** SPEC007 / RF6 — Contract of GET /api/search, independent of Next for unit tests. */
export async function searchResponse(
  raw: { q: string | null; fw: string | null; limit: string | null },
  load: (params: SearchParams) => Promise<SearchData>,
  now: Date = new Date(),
): Promise<SearchApiResponse> {
  const parsed = parseSearchParams(raw.q, raw.fw, raw.limit);
  if (!parsed.ok) return { status: 400, body: { error: parsed.error } };

  const data = await load(parsed.value);
  if (!data.ok) return { status: 503, body: { error: "búsqueda no disponible" } };

  return {
    status: 200,
    body: buildSearchResponse({
      params: parsed.value,
      rows: data.rows,
      degraded: data.degraded,
      staleDays: data.staleDays,
      now,
    }),
  };
}
