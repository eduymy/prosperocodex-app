import type { RepoCategory } from "./categories";
import { buildRanking, categoryTabs, parseCategory, type RankingItem, type RankingRow } from "./ranking";

type RowsResult = { ok: true; rows: RankingRow[] } | { ok: false };

export type RankingResponse =
  | { status: 200; body: { updatedAt: string | null; items: RankingItem[]; archived: RankingRow[] } }
  | { status: 400 | 503; body: { error: string } };

type CategoriesResult = { ok: true; categories: RepoCategory[] } | { ok: false };

/** SPEC003 / RF6 — Contract of GET /api/ranking, independent of Next for unit tests. */
export async function rankingResponse(
  categoria: string[],
  loadRows: () => Promise<RowsResult>,
  loadCategories: () => Promise<CategoriesResult>,
): Promise<RankingResponse> {
  // Valid values are the enabled categories (SPEC016). Without category data they are the slugs present in the rows.
  const categories = await loadCategories();
  let result: RowsResult | null = null;
  let valid: string[];
  if (categories.ok) {
    valid = categoryTabs(categories.categories, []).map((t) => t.slug);
  } else {
    result = await loadRows();
    valid = result.ok ? categoryTabs(null, result.rows).map((t) => t.slug) : [];
  }
  const category = parseCategory(categoria, valid);
  if (category === "invalid" && (categories.ok || result?.ok)) return { status: 400, body: { error: "categoría no válida" } };

  result ??= await loadRows();
  if (!result.ok) return { status: 503, body: { error: "ranking no disponible" } };

  const { updatedAt, items, archived } = buildRanking(result.rows, category === "invalid" ? null : category);
  return { status: 200, body: { updatedAt, items, archived } };
}
