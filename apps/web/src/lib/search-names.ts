import { foldName, type ProjectName } from "./name-suggestions";

/** SPEC025 / D1 — List of project names and contract of GET /api/search/names (pure, server side). */

export type RepoNameRow = { full_name: string; category: string | null };
export type MatrixNameRow = { name: string; kind: string | null };

/**
 * Names of the followed repos (without the owner) and of the projects of the radar matrix, once each
 * (ignoring case, accents and hyphens; the repo spelling wins) and in alphabetical order. The category
 * is its label, when there is one.
 */
export function buildNameList(
  repos: RepoNameRow[],
  matrix: MatrixNameRow[],
  categoryLabels: ReadonlyMap<string, string>,
): ProjectName[] {
  const list = new Map<string, ProjectName>();
  const add = (name: string, slug: string | null) => {
    const key = foldName(name);
    if (!key) return;
    const category = (slug && categoryLabels.get(slug)) || undefined;
    const known = list.get(key);
    if (!known) list.set(key, category ? { name, category } : { name });
    else if (!known.category && category) known.category = category;
  };
  // Sorted input so that the winner between repeated names does not depend on the database order.
  for (const repo of [...repos].sort((a, b) => a.full_name.localeCompare(b.full_name))) {
    add(repo.full_name.slice(repo.full_name.indexOf("/") + 1), repo.category);
  }
  for (const entry of [...matrix].sort((a, b) => a.name.localeCompare(b.name))) add(entry.name.trim(), entry.kind);
  return [...list.values()].sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));
}

export type NamesResult = { ok: true; names: ProjectName[] } | { ok: false };

/** Five minutes in the browser; short, because a shared cache is not purged by the panel tags. */
export const NAMES_CACHE_CONTROL = "public, max-age=300";

export async function searchNamesResponse(load: () => Promise<NamesResult>) {
  const result = await load();
  return result.ok
    ? { status: 200, body: { names: result.names }, headers: { "Cache-Control": NAMES_CACHE_CONTROL } }
    : { status: 503, body: { error: "nombres no disponibles" }, headers: { "Cache-Control": "no-store" } };
}
