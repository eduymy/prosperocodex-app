import type { NextRequest } from "next/server";
import { getCategories } from "@/lib/get-categories";
import { getRankingRows } from "@/lib/get-ranking";
import { rankingResponse } from "@/lib/ranking-response";

/** SPEC003 / RF6 — Same data as the dashboard: `{ updatedAt, items, archived }`. */
export async function GET(request: NextRequest) {
  const { status, body } = await rankingResponse(
    request.nextUrl.searchParams.getAll("categoria"),
    getRankingRows,
    getCategories,
  );
  return Response.json(body, { status });
}
