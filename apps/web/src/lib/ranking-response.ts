import { buildRanking, parseCategory, type RankingItem, type RankingRow } from "./ranking";

type RowsResult = { ok: true; rows: RankingRow[] } | { ok: false };

export type RankingResponse =
  | { status: 200; body: { updatedAt: string | null; items: RankingItem[]; archived: RankingRow[] } }
  | { status: 400 | 503; body: { error: string } };

/** SPEC003 / RF6 — Contract of GET /api/ranking, independent of Next for unit tests. */
export async function rankingResponse(
  categoria: string[],
  loadRows: () => Promise<RowsResult>,
): Promise<RankingResponse> {
  const category = parseCategory(categoria);
  if (category === "invalid") return { status: 400, body: { error: "categoría no válida" } };

  const result = await loadRows();
  if (!result.ok) return { status: 503, body: { error: "ranking no disponible" } };

  const { updatedAt, items, archived } = buildRanking(result.rows, category);
  return { status: 200, body: { updatedAt, items, archived } };
}
