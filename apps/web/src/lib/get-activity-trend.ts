import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { buildTrends, type ActivityTrend, type SnapshotRow } from "./activity-trend";
import { CACHE_TAGS } from "./cache-tags";
import { getSupabase } from "./supabase";

export type ActivityTrendsResult = { ok: true; trends: Record<string, ActivityTrend> } | { ok: false };

const PAGE = 1000; // PostgREST page size; 4 snapshots/day x 7 days x ~35 repos already needs a second page
const MAX_PAGES = 10;

/**
 * SPEC012 / RF10 — Snapshot series of the ranked repos inside `trend_window_days`, in one query
 * (`github_repo_snapshots` joined to `github_repos` for the name, filtered with `in` and a date,
 * paged only because of PostgREST's row cap). Same tag as the ranking, so the admin panel
 * invalidates both. A failure only hides the sparklines (the ranking itself does not depend on it).
 */
export async function getActivityTrends(
  fullNames: string[],
  windowDays: number,
): Promise<ActivityTrendsResult> {
  "use cache";
  cacheTag(CACHE_TAGS.ranking);
  try {
    if (fullNames.length === 0) {
      cacheLife("hours");
      return { ok: true, trends: {} };
    }
    const supabase = getSupabase();
    const now = new Date();
    const since = new Date(now.getTime() - windowDays * 24 * 3600 * 1000).toISOString();
    const rows: SnapshotRow[] = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const { data, error } = await supabase
        .from("github_repo_snapshots")
        .select("captured_at, stars, commits_30d, github_repos!inner(full_name)")
        .in("github_repos.full_name", fullNames)
        .gte("captured_at", since)
        .order("captured_at", { ascending: true })
        .order("repo_id", { ascending: true })
        .range(page * PAGE, page * PAGE + PAGE - 1);
      if (error) throw new Error("snapshot query failed");
      for (const r of (data ?? []) as unknown as {
        captured_at: string;
        stars: number | null;
        commits_30d: number | null;
        github_repos: { full_name: string };
      }[]) {
        rows.push({
          full_name: r.github_repos.full_name,
          captured_at: r.captured_at,
          stars: r.stars,
          commits_30d: r.commits_30d,
        });
      }
      if ((data?.length ?? 0) < PAGE) break;
    }
    cacheLife("hours");
    return { ok: true, trends: buildTrends(rows, windowDays, now) };
  } catch {
    cacheLife("seconds");
    return { ok: false };
  }
}
