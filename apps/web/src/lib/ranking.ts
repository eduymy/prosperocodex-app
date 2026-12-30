/** SPEC003 — Pure helpers for the activity ranking (no I/O, safe to unit test). */
import { activeCategories, type RepoCategory } from "./categories";
import { numberFormat } from "./number-format";

/** One tab of the category filter. */
export type CategoryTab = { slug: string; label: string };

/** One row of the `app_ranking` view (columns the UI and API use). */
export type RankingRow = {
  full_name: string;
  html_url: string | null;
  /** Slug of `repo_categories`; may be a disabled category (D6) or, in theory, an unknown one. */
  category: string;
  description: string | null;
  archived: boolean;
  stars: number;
  forks: number;
  commits_30d: number;
  latest_release_tag: string | null;
  latest_release_at: string | null;
  last_commit_at: string | null;
  last_synced_at: string | null;
  score: number;
  stars_n: number;
  commits_n: number;
  recency_n: number;
  recency_source: "release" | "commit" | "none";
  rank: number | null;
  category_rank: number | null;
  stars_delta: number | null;
  /** Public icon of the app (`catalog_apps.image_url`). `app_ranking` does not expose it yet: the UI is ready for it. */
  image_url?: string | null;
};

export type RankingItem = RankingRow & { position: number };

export type Ranking = {
  updatedAt: string | null;
  items: RankingItem[];
  archived: RankingRow[];
};

export const RANKING_COLUMNS =
  "full_name, html_url, category, description, archived, stars, forks, commits_30d, " +
  "latest_release_tag, latest_release_at, last_commit_at, last_synced_at, score, stars_n, " +
  "commits_n, recency_n, recency_source, rank, category_rank, stars_delta";

/**
 * Tabs of the filter: the enabled categories, the ones with more repos first and then in `sort_order`
 * (SPEC016 / D6; a disabled one has no tab even if repos still use it). With no category data (`null`, the load failed) the tabs are the slugs present in `rows`.
 */
export function categoryTabs(categories: RepoCategory[] | null, rows: RankingRow[]): CategoryTab[] {
  if (categories) {
    const repos = new Map<string, number>();
    for (const { category } of rows) repos.set(category, (repos.get(category) ?? 0) + 1);
    // `sort` is stable: a tie keeps the `sort_order`.
    return activeCategories(categories)
      .sort((a, b) => (repos.get(b.slug) ?? 0) - (repos.get(a.slug) ?? 0))
      .map((c) => ({ slug: c.slug, label: c.label }));
  }
  return [...new Set(rows.map((r) => r.category))].sort().map((slug) => ({ slug, label: slug }));
}

/**
 * Reads `?categoria=` against the slugs that have a tab. Missing or empty → `null` (all categories); a
 * known slug → that category; anything else → `"invalid"` (the page falls back to all, the API answers 400).
 */
export function parseCategory(
  param: string | string[] | null | undefined,
  validSlugs: readonly string[],
): string | null | "invalid" {
  const value = Array.isArray(param) ? param[0] : param;
  if (value == null || value === "") return null;
  return validSlugs.includes(value) ? value : "invalid";
}

/** Href of the ranking by category (`null` → all) and page. Shareable: both live in the URL. */
export function rankingHref(category: string | null, basePath = "/ranking", page = 1): string {
  const query = [
    category === null ? "" : `categoria=${encodeURIComponent(category)}`,
    page > 1 ? `pagina=${page}` : "",
  ].filter(Boolean);
  return query.length > 0 ? `${basePath}?${query.join("&")}` : basePath;
}

/** Apps per page of `/ranking` (SPEC030 / D11). */
export const RANKING_PAGE_SIZE = 25;

/** The page asked in `?pagina=`. One that does not exist, or is not a number, falls back to the first (`missing`). */
export function paginate<T>(items: readonly T[], param: string | string[] | undefined, size = RANKING_PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const raw = Array.isArray(param) ? param[0] : param;
  const asked = !raw ? 1 : /^[1-9]\d{0,5}$/.test(raw) ? Number(raw) : null;
  const missing = asked === null || asked > pages;
  const page = missing ? 1 : asked;
  return { items: items.slice((page - 1) * size, page * size), page, pages, missing };
}

/** Splits the view rows into the ranked list (optionally by category) and the archived ones. */
export function buildRanking(rows: RankingRow[], category: string | null): Ranking {
  const inScope = rows.filter((r) => category === null || r.category === category);
  const rankOf = (r: RankingRow) => (category === null ? r.rank : r.category_rank) ?? Infinity;

  const items = inScope
    .filter((r) => !r.archived)
    .sort((a, b) => rankOf(a) - rankOf(b) || a.full_name.localeCompare(b.full_name))
    .map((r) => ({ ...r, position: rankOf(r) }));

  const archived = inScope
    .filter((r) => r.archived)
    .sort((a, b) => b.stars - a.stars || a.full_name.localeCompare(b.full_name));

  const synced = rows.map((r) => r.last_synced_at).filter((d): d is string => d !== null);
  const updatedAt = synced.length
    ? synced.reduce((max, d) => (Date.parse(d) > Date.parse(max) ? d : max))
    : null;

  return { updatedAt, items, archived };
}

const relative = new Intl.RelativeTimeFormat("es", { numeric: "always", style: "long" });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

/** "hace 3 días", "hace 2 horas"… Future dates (clock skew) read as "hace un momento". */
export function formatRelative(date: string | Date, now: Date = new Date()): string {
  const seconds = (now.getTime() - new Date(date).getTime()) / 1000;
  for (const [unit, size] of UNITS) {
    if (seconds >= size) return relative.format(-Math.floor(seconds / size), unit);
  }
  return "hace un momento";
}

/** "▲ +12 ★ en 7 días" / "▼ −3 ★ en 7 días"; `null` when there is no trend to show. */
export function formatTrend(delta: number | null, windowDays: number): string | null {
  if (delta === null || delta === 0) return null;
  const sign = delta > 0 ? `▲ +${delta}` : `▼ −${Math.abs(delta)}`;
  return `${sign} ★ en ${windowDays} días`;
}

const integer = numberFormat();
export const formatNumber = (n: number) => integer.format(n);
export const formatScore = (score: number) => score.toFixed(1).replace(".", ",");
