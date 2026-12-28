import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_TAGS } from "./cache-tags";
import { CATEGORY_COLUMNS, sortCategories, type RepoCategory } from "./categories";
import { getSupabase } from "./supabase";

export type CategoriesResult = { ok: true; categories: RepoCategory[] } | { ok: false };

/**
 * SPEC016 / RF6 — Every row of `repo_categories` (also the disabled ones), sorted by `sort_order`.
 * Callers filter with the helpers of `./categories`. The admin panel invalidates `CACHE_TAGS.categories`
 * when a category changes. A failure is returned (not thrown) and cached only for seconds.
 */
export async function getCategories(): Promise<CategoriesResult> {
  "use cache";
  cacheTag(CACHE_TAGS.categories);
  try {
    const { data, error } = await getSupabase().from("repo_categories").select(CATEGORY_COLUMNS);
    if (error) throw new Error("categories query failed");
    cacheLife("hours");
    return { ok: true, categories: sortCategories((data ?? []) as RepoCategory[]) };
  } catch {
    cacheLife("seconds");
    return { ok: false };
  }
}
