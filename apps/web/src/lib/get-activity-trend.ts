import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { buildTrends, type ActivityTrend, type SnapshotRow } from "./activity-trend";
import { CACHE_TAGS } from "./cache-tags";
import { getSupabase } from "./supabase";

export type ActivityTrendsResult = { ok: true; trends: Record<string, ActivityTrend> } | { ok: false };

/**
 * SPEC012 / RF10, SPEC030 / RNF4 — Snapshot series of every followed repo inside `trend_window_days`: the
 * last one of each day, in one request whatever the number of repos (`repo_daily_snapshots`). Same tag as
 * the ranking, so the admin panel invalidates both. A failure only hides the sparklines (the ranking
 * itself does not depend on it).
 */
export async function getActivityTrends(windowDays: number): Promise<ActivityTrendsResult> {
  "use cache";
  cacheTag(CACHE_TAGS.ranking);
  try {
    const { data, error } = await getSupabase().rpc("repo_daily_snapshots", { days: windowDays });
    if (error || !Array.isArray(data)) throw new Error("snapshot query failed");
    cacheLife("hours");
    return { ok: true, trends: buildTrends(data as SnapshotRow[], windowDays, new Date()) };
  } catch {
    cacheLife("seconds");
    return { ok: false };
  }
}
