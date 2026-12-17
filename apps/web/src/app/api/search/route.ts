import type { NextRequest } from "next/server";
import { getSearchData } from "@/lib/get-search";
import { searchResponse } from "@/lib/search-response";

/** SPEC007 / RF6 — `{ query, firmware, degraded, warnings, results }` for `?q=&fw=&limit=`. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const { status, body } = await searchResponse(
    { q: params.get("q"), fw: params.get("fw"), limit: params.get("limit") },
    getSearchData,
  );
  return Response.json(body, { status });
}
