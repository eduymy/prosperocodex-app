import type { NextRequest } from "next/server";
import { getSearchData } from "@/lib/get-search";
import { rawFiltersFromSearchParams } from "@/lib/search";
import { searchResponse } from "@/lib/search-response";

/** SPEC007 / RF6 — `{ query, firmware, degraded, warnings, order, filters, results, groups }` for `?q=&fw=&limit=` plus SPEC015 `orden|fuente|desde|estado|repo|canal`. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const { status, body } = await searchResponse(
    { q: params.get("q"), fw: params.get("fw"), limit: params.get("limit"), filters: rawFiltersFromSearchParams(params) },
    getSearchData,
  );
  return Response.json(body, { status });
}
