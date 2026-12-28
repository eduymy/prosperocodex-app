/** SPEC016 / RF6 — Pure helpers for the repo categories read from `repo_categories` (no I/O, safe to unit test). */

export type RepoCategory = {
  slug: string;
  label: string;
  /** Lucide icon key (kebab-case). */
  icon: string;
  /** Hue 0–359 of the generated cover. */
  hue: number;
  keywords: string[];
  sort_order: number;
  enabled: boolean;
  /** SPEC017: radar block this category feeds (null = none). */
  radar_kind?: "exploit" | "hen" | "payload" | null;
};

export const CATEGORY_COLUMNS = "slug, label, icon, hue, keywords, sort_order, enabled, radar_kind";

/** Sorted copy: `sort_order`, then `slug` for a stable order. */
export function sortCategories(rows: RepoCategory[]): RepoCategory[] {
  return [...rows].sort((a, b) => a.sort_order - b.sort_order || a.slug.localeCompare(b.slug));
}

/** Enabled categories (the ones offered in selectors). */
export function activeCategories(categories: RepoCategory[]): RepoCategory[] {
  return categories.filter((c) => c.enabled);
}

/** Slugs a form may submit: the enabled ones. */
export function activeSlugs(categories: RepoCategory[]): string[] {
  return activeCategories(categories).map((c) => c.slug);
}

export function categoryMap(categories: RepoCategory[]): Map<string, RepoCategory> {
  return new Map(categories.map((c) => [c.slug, c]));
}

/** Label of a category; an unknown slug falls back to the slug itself. */
export function categoryLabel(map: Map<string, RepoCategory>, slug: string): string {
  return map.get(slug)?.label ?? slug;
}

/**
 * Options of a selector: the enabled categories, plus `current` when it is disabled (D6) so a repo
 * that already has it keeps showing it as selected. An unknown `current` is added with its slug.
 */
export function selectorOptions(categories: RepoCategory[], current?: string | null): { slug: string; label: string; disabled: boolean }[] {
  const options = activeCategories(categories).map((c) => ({ slug: c.slug, label: c.label, disabled: false }));
  if (current && !options.some((o) => o.slug === current)) {
    const known = categories.find((c) => c.slug === current);
    options.push({ slug: current, label: known ? `${known.label} (desactivada)` : current, disabled: true });
  }
  return options;
}
