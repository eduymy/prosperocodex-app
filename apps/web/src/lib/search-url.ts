import type { AppliedFilter, SearchOrder } from "./search";

/** SPEC015 / T5 — Links of `/buscar` (chips, "Solo este repo"). Pure: the URL is the state of the page. */

export type SearchHrefInput = {
  q: string;
  /** Raw firmware text as typed (kept as is). */
  fw?: string;
  /** SPEC009: detected version the user discarded; dropped once `fw` is chosen. */
  sinfw?: string | null;
  order?: SearchOrder;
  applied?: readonly AppliedFilter[];
};

/** `/buscar?q=…&fw=…&orden=fecha&fuente=…`. `orden` is omitted when it is the default. */
export function searchHref({ q, fw, sinfw, order, applied = [] }: SearchHrefInput): string {
  const sp = new URLSearchParams();
  sp.set("q", q);
  if (fw && fw.trim() !== "") sp.set("fw", fw.trim());
  else if (sinfw) sp.set("sinfw", sinfw);
  if (order && order !== "relevancia") sp.set("orden", order);
  for (const f of applied) sp.append(f.type, f.value);
  return `/buscar?${sp.toString()}`;
}

/** The same search without one `type=value` pair (everything else stays). */
export function removeFilterHref(input: SearchHrefInput, filter: Pick<AppliedFilter, "type" | "value">): string {
  const applied = (input.applied ?? []).filter((f) => !(f.type === filter.type && f.value === filter.value));
  return searchHref({ ...input, applied });
}

/** The same search without any filter: `q`, `fw` and `orden` stay. */
export const clearFiltersHref = (input: SearchHrefInput): string => searchHref({ ...input, applied: [] });

/** The same search narrowed to one repo or channel (replaces a previous one of the same type). */
export function onlyHref(input: SearchHrefInput, filter: { type: "repo" | "canal"; value: string }): string {
  const applied = (input.applied ?? []).filter((f) => f.type !== filter.type);
  return searchHref({ ...input, applied: [...applied, { ...filter, label: "" }] });
}

const GITHUB_REPO = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:[/?#]|$)/i;

/** `owner/repo` of any `https://github.com/owner/repo…` URL (README or release), or null. */
export function githubRepoOf(url: string): string | null {
  const m = GITHUB_REPO.exec(url);
  if (!m) return null;
  const [owner, repo] = [m[1], m[2]];
  if (owner === "." || owner === ".." || repo === "." || repo === "..") return null;
  return `${owner}/${repo}`;
}
