/** SPEC013 / RF2 — Pure helpers for the score explanation of `/ranking` (no I/O). */

/** Columns of `score_settings` that the page shows (anon can read the whole table). */
export type ScoreSettings = {
  w_stars: number;
  w_commits: number;
  w_recency: number;
  recency_half_life_days: number;
  fallback_factor: number;
  trend_window_days: number;
};

export const SCORE_SETTINGS_COLUMNS =
  "w_stars, w_commits, w_recency, recency_half_life_days, fallback_factor, trend_window_days";

export type ScoreWeight = { key: "stars" | "commits" | "recency"; label: string; description: string; percent: number };

/** Weight as a whole percentage ("0.30" → 30). Weights have two decimals, so rounding is exact. */
export function toPercent(weight: number): number {
  return Math.round(Number(weight) * 100);
}

const days = (n: number) => `${new Intl.NumberFormat("es", { maximumFractionDigits: 1 }).format(n)} ${n === 1 ? "día" : "días"}`;

/** The three weighted metrics, in the order of the formula, with their weight read from the database. */
export function scoreWeights(s: ScoreSettings): ScoreWeight[] {
  return [
    { key: "stars", label: "Estrellas", description: "popularidad total del repo", percent: toPercent(s.w_stars) },
    { key: "commits", label: "Commits (30 días)", description: "actividad reciente de desarrollo", percent: toPercent(s.w_commits) },
    {
      key: "recency",
      label: "Recencia",
      description: `tiempo desde la última release; baja a la mitad cada ${days(s.recency_half_life_days)}`,
      percent: toPercent(s.w_recency),
    },
  ];
}

/** Sentence about repos without releases: the last commit counts, discounted by the fallback factor. */
export function fallbackText(s: ScoreSettings): string {
  return `Sin releases, la recencia sale del último commit y se multiplica por ${new Intl.NumberFormat("es").format(s.fallback_factor)}.`;
}
