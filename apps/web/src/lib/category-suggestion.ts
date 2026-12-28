/** SPEC016 / RF3 — Pure helpers for the category suggested to a candidate (`category_match` RPC). */

export type CategoryMatch = { slug: string; keyword: string; in_name: boolean };

/** First valid row of a `category_match` response (0 or 1 rows); anything malformed is "no suggestion". */
export function parseCategoryMatch(data: unknown): CategoryMatch | null {
  if (!Array.isArray(data) || data.length === 0) return null;
  const row = data[0] as Partial<CategoryMatch> | null;
  if (!row || typeof row.slug !== "string" || !row.slug || typeof row.keyword !== "string" || !row.keyword) return null;
  return { slug: row.slug, keyword: row.keyword, in_name: row.in_name === true };
}

/** Text shown next to the selector, or null without suggestion. */
export function suggestionText(match: CategoryMatch | null): string | null {
  return match ? `Sugerida por «${match.keyword}»` : null;
}

/** Preselected slug: the suggestion only when it is one of the offered (enabled) options (D2). */
export function preselectedSlug(match: CategoryMatch | null, offered: string[]): string {
  return match && offered.includes(match.slug) ? match.slug : "";
}
