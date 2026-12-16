import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_TAGS } from "./cache-tags";
import { RANKING_COLUMNS, type RankingRow } from "./ranking";
import { getSupabase } from "./supabase";

export type RankingRowsResult =
  | { ok: true; rows: RankingRow[]; trendWindowDays: number }
  | { ok: false };

/**
 * SPEC003 / RF7 — Reads `app_ranking` at most once per hour (data changes every 6 h).
 * Shared by the dashboard and /api/ranking. Failures are returned (not thrown) and cached
 * only for seconds, so a transient DB error does not stick for an hour.
 */
export async function getRankingRows(): Promise<RankingRowsResult> {
  "use cache";
  cacheTag(CACHE_TAGS.ranking); // SPEC006 / RF19: the admin panel invalidates it
  try {
    const supabase = getSupabase();
    const [ranking, settings] = await Promise.all([
      supabase.from("app_ranking").select(RANKING_COLUMNS),
      supabase.from("score_settings").select("trend_window_days").limit(1).maybeSingle(),
    ]);
    if (ranking.error || settings.error) throw new Error("ranking query failed");
    cacheLife("hours");
    return {
      ok: true,
      rows: (ranking.data ?? []) as unknown as RankingRow[],
      trendWindowDays: settings.data?.trend_window_days ?? 7,
    };
  } catch {
    cacheLife("seconds");
    return { ok: false };
  }
}
