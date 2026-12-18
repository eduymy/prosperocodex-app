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

/**
 * SPEC008 — A video and its transcript share `source_url`, but they are two documents: the video card
 * (title and description) and a transcript card (timestamped fragments) stay apart.
 */
const groupKey = (r: SearchResult) => (r.source_kind === "youtube_transcript" ? `${r.source_url}#transcript` : r.source_url);

/** Groups results by document. Cards are ordered by their best fragment, fragments by score (stable on ties). */
export function groupResults(results: SearchResult[]): ResultGroup[] {
  const byKey = new Map<string, SearchResult[]>();
  for (const r of results) {
    const key = groupKey(r);
    const list = byKey.get(key);
    if (list) list.push(r);
    else byKey.set(key, [r]);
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
