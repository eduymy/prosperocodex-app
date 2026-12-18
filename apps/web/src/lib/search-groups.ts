import type { SearchResult } from "./search";

/** SPEC013 / RF4 — Fragments of the same document grouped in one card. Pure, the API contract is untouched. */

export type ResultGroup = {
  /** Identity of the document: its source URL (every chunk of a document shares it). */
  key: string;
  /** Best fragment: the card's title, citation, dates, status and firmware come from it. */
  best: SearchResult;
  /** All fragments of the document, best score first (includes `best`). */
  fragments: SearchResult[];
  /** True only if every fragment matches the requested firmware. */
  firmwareMatch: boolean;
};

/** Groups results by document. Cards are ordered by their best fragment, fragments by score (stable on ties). */
export function groupResults(results: SearchResult[]): ResultGroup[] {
  const byKey = new Map<string, SearchResult[]>();
  for (const r of results) {
    const list = byKey.get(r.source_url);
    if (list) list.push(r);
    else byKey.set(r.source_url, [r]);
  }
  const groups: ResultGroup[] = [];
  for (const [key, list] of byKey) {
    const fragments = list.map((r, i) => ({ r, i })).sort((a, b) => b.r.score - a.r.score || a.i - b.i).map((x) => x.r);
    groups.push({ key, best: fragments[0], fragments, firmwareMatch: fragments.every((f) => f.firmware_match) });
  }
  return groups
    .map((g, i) => ({ g, i }))
    .sort((a, b) => b.g.best.score - a.g.best.score || a.i - b.i)
    .map((x) => x.g);
}

/** Kinds that carry a YouTube video (and therefore a thumbnail). */
export const isVideoKind = (kind: string) => kind === "youtube" || kind === "youtube_transcript";

export type SourceBrand = "github" | "youtube" | "other";

export const sourceBrand = (kind: string): SourceBrand =>
  kind === "github" ? "github" : isVideoKind(kind) ? "youtube" : "other";
