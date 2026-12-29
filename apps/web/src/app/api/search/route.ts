import type { NextRequest } from "next/server";
import { getChannelNames } from "@/lib/get-channel-names";
import { getLatestFirmware } from "@/lib/get-radar";
import { getSearchData } from "@/lib/get-search";
import { rawFiltersFromSearchParams } from "@/lib/search";
import { searchResponse } from "@/lib/search-response";

/** SPEC007 / RF6 — `{ query, firmware, detected_firmware, degraded, warnings, order, filters, results, groups }` for `?q=&fw=&limit=` plus SPEC015 `orden|fuente|desde|estado|repo|canal`. SPEC009: `detected_firmware` is informative
 * only; `corrected_query` is the text searched when a mistyped name was fixed; `degraded` is always false.
 * `limit` (1–50, default 10) counts sources, so `results` may hold up to 6 fragments for each one. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const { status, body } = await searchResponse(
    { q: params.get("q"), fw: params.get("fw"), limit: params.get("limit"), filters: rawFiltersFromSearchParams(params) },
    getSearchData,
    new Date(),
    getLatestFirmware,
    getChannelNames,
  );
  return Response.json(body, { status });
}
