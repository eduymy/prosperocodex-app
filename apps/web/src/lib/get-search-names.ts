import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_TAGS } from "./cache-tags";
import { getCategories } from "./get-categories";
import { buildNameList, type MatrixNameRow, type NamesResult, type RepoNameRow } from "./search-names";
import { getSupabase } from "./supabase";

/**
 * SPEC025 / D1, D2 — Project names for the search suggestions, with the anon client. The panel
 * invalidates these tags when repos (`ranking`, `radar`), the matrix (`radar`) or the categories
 * change; the hourly revalidation covers writes that do not go through the panel. Failures are
 * returned, not thrown, and cached only for seconds.
 */
export async function getSearchNames(): Promise<NamesResult> {
  "use cache";
  cacheTag(CACHE_TAGS.ranking, CACHE_TAGS.radar, CACHE_TAGS.categories);
  try {
    const supabase = getSupabase();
    const [repos, matrix, categories] = await Promise.all([
      supabase.from("github_repos").select("full_name, category").eq("tracked", true),
      supabase.from("firmware_compat").select("name, kind"),
      getCategories(),
    ]);
    if (repos.error || matrix.error) throw new Error("names query failed");
    // Without categories the names still help, but that answer must not last.
    if (categories.ok) cacheLife("hours");
    else cacheLife("seconds");
    const labels = new Map(categories.ok ? categories.categories.map((c) => [c.slug, c.label]) : []);
    return {
      ok: true,
      names: buildNameList((repos.data ?? []) as RepoNameRow[], (matrix.data ?? []) as MatrixNameRow[], labels),
    };
  } catch {
    cacheLife("seconds");
    return { ok: false };
  }
}
