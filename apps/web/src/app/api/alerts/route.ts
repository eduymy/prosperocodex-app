import type { NextRequest } from "next/server";
import { alertsResponse } from "@/lib/alerts-response";
import { getAlertsData } from "@/lib/get-alerts";

/** SPEC005 / RF13 — `{ generatedAt, lastBuildAt, items }`, optionally filtered by `?type=`. */
export async function GET(request: NextRequest) {
  const { status, body } = await alertsResponse(request.nextUrl.searchParams.get("type"), getAlertsData);
  return Response.json(body, { status });
}
