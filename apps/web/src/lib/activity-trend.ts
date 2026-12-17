/**
 * SPEC012 / T9 — Pure helpers for the ranking sparklines (no I/O, safe to unit test).
 *
 * Metric (RF10 allows "stars or 30-day commits"): stars, because they are the headline of the row
 * and of `stars_delta`. If stars did not move inside the window the line would be flat and say
 * nothing, so the series falls back to `commits_30d` (a rolling count that does move) and the
 * text names the metric it shows. If neither moves, stars are shown as "sin cambios".
 */
import { formatNumber } from "./ranking";

export type SnapshotRow = {
  full_name: string;
  captured_at: string;
  stars: number | null;
  commits_30d: number | null;
};

export type TrendMetric = "stars" | "commits";
export type TrendDirection = "up" | "down" | "flat";
export type TrendPoint = { day: string; value: number };

export type ActivityTrend = {
  metric: TrendMetric;
  points: TrendPoint[];
  start: number;
  end: number;
  direction: TrendDirection;
  /** Server-rendered alternative text, e.g. "Estrellas en 7 días: de 120 a 134, subiendo". */
  text: string;
};

export const NO_TREND_TEXT = "Sin datos suficientes de tendencia";

const DIRECTION_LABELS: Record<TrendDirection, string> = {
  up: "subiendo",
  down: "bajando",
  flat: "sin cambios",
};

/** One point per UTC day (the latest sample of that day), oldest first. */
export function dailySeries(
  rows: { captured_at: string; value: number | null }[],
  since: Date,
): TrendPoint[] {
  const byDay = new Map<string, { at: number; value: number }>();
  for (const row of rows) {
    const at = Date.parse(row.captured_at);
    if (row.value === null || Number.isNaN(at) || at < since.getTime()) continue;
    const day = new Date(at).toISOString().slice(0, 10);
    const current = byDay.get(day);
    if (!current || at > current.at) byDay.set(day, { at, value: row.value });
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, { value }]) => ({ day, value }));
}

export function directionOf(start: number, end: number): TrendDirection {
  return end > start ? "up" : end < start ? "down" : "flat";
}

export function describeTrend(
  metric: TrendMetric,
  start: number,
  end: number,
  windowDays: number,
): string {
  const label = metric === "stars" ? `Estrellas en ${windowDays} días` : `Commits en 30 días, a lo largo de ${windowDays} días`;
  return `${label}: de ${formatNumber(start)} a ${formatNumber(end)}, ${DIRECTION_LABELS[directionOf(start, end)]}`;
}

/** Trend of one repo, or `null` with fewer than 2 daily points (no sparkline then). */
export function buildTrend(rows: SnapshotRow[], windowDays: number, now: Date): ActivityTrend | null {
  const since = new Date(now.getTime() - windowDays * 24 * 3600 * 1000);
  const stars = dailySeries(rows.map((r) => ({ captured_at: r.captured_at, value: r.stars })), since);
  const commits = dailySeries(rows.map((r) => ({ captured_at: r.captured_at, value: r.commits_30d })), since);
  const moved = (s: TrendPoint[]) => s.length >= 2 && s[0].value !== s[s.length - 1].value;

  let metric: TrendMetric = "stars";
  let points = stars;
  if (!moved(stars) && moved(commits)) {
    metric = "commits";
    points = commits;
  }
  if (points.length < 2) return null;

  const start = points[0].value;
  const end = points[points.length - 1].value;
  return {
    metric,
    points,
    start,
    end,
    direction: directionOf(start, end),
    text: describeTrend(metric, start, end, windowDays),
  };
}

/** Groups the snapshots by repo and builds one trend per repo that has enough data. */
export function buildTrends(
  rows: SnapshotRow[],
  windowDays: number,
  now: Date,
): Record<string, ActivityTrend> {
  const byRepo = new Map<string, SnapshotRow[]>();
  for (const row of rows) {
    const list = byRepo.get(row.full_name);
    if (list) list.push(row);
    else byRepo.set(row.full_name, [row]);
  }
  const trends: Record<string, ActivityTrend> = {};
  for (const [name, list] of byRepo) {
    const trend = buildTrend(list, windowDays, now);
    if (trend) trends[name] = trend;
  }
  return trends;
}
