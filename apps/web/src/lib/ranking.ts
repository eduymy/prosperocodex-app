/** SPEC003 — Pure helpers for the activity ranking (no I/O, safe to unit test). */
import { numberFormat } from "./number-format";

export const CATEGORY_LABELS = {
  hen: "HEN",
  exploit: "Exploits",
  payload: "Payloads",
  "game-manager": "Gestores de juegos",
  emulator: "Emuladores",
  themes: "Temas",
  network: "Red",
  tools: "Herramientas",
} as const;

export type Category = keyof typeof CATEGORY_LABELS;
export const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[];

/** One row of the `app_ranking` view (columns the UI and API use). */
export type RankingRow = {
  full_name: string;
  html_url: string | null;
  category: Category;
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
  categories: Category[];
  items: RankingItem[];
  archived: RankingRow[];
};

export const RANKING_COLUMNS =
  "full_name, html_url, category, description, archived, stars, forks, commits_30d, " +
  "latest_release_tag, latest_release_at, last_commit_at, last_synced_at, score, stars_n, " +
  "commits_n, recency_n, recency_source, rank, category_rank, stars_delta";

export function isCategory(value: unknown): value is Category {
  return typeof value === "string" && Object.hasOwn(CATEGORY_LABELS, value);
}

/**
 * Reads `?categoria=`. Missing or empty → `null` (all categories); a known slug → that
 * category; anything else → `"invalid"` (the page falls back to all, the API answers 400).
 */
export function parseCategory(param: string | string[] | null | undefined): Category | null | "invalid" {
  const value = Array.isArray(param) ? param[0] : param;
  if (value == null || value === "") return null;
  return isCategory(value) ? value : "invalid";
}

/** Href of the ranking filtered by category (`null` → all). Shareable: the filter lives in the URL. */
export function rankingHref(category: Category | null, basePath = "/ranking"): string {
  return category === null ? basePath : `${basePath}?categoria=${category}`;
}

/** Splits the view rows into the ranked list (optionally by category) and the archived ones. */
export function buildRanking(rows: RankingRow[], category: Category | null): Ranking {
  const present = new Set(rows.map((r) => r.category));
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

  return { updatedAt, categories: CATEGORIES.filter((c) => present.has(c)), items, archived };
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
