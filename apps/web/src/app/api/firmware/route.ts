import type { NextRequest } from "next/server";
import { getRadarData } from "@/lib/get-radar";
import { radarResponse } from "@/lib/radar-response";

/** SPEC004 / RF7 — `{ fw, latestFirmware, staleAfterDays, items, patched, signals }`. */
export async function GET(request: NextRequest) {
  const { status, body } = await radarResponse(request.nextUrl.searchParams.get("fw"), getRadarData);
  return Response.json(body, { status });
}
