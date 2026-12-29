import type { SearchOrder, SearchResult } from "./search";

/** SPEC013 / RF4 — Fragments of the same source grouped in one card. Pure. */

export type ResultGroup = {
  /** Identity of the source: its URL (shared by every chunk of a document, and by a video and its transcript). */
  key: string;
  /** Best fragment: the card's title, citation, dates, status and firmware come from it. */
  best: SearchResult;
  /**
   * All fragments of the card (includes `best`): best score first, except the transcript ones, which
   * come last and by minute (SPEC009 / RF6). `best` need not be the first one.
   */
  fragments: SearchResult[];
  /** True only if every fragment matches the requested firmware. */
  firmwareMatch: boolean;
  /**
   * SPEC015 / T4 — Only on a repo's release card: the other matching releases of the same repo, newest first
   * (`best` is the newest one valid for the firmware, or the newest if none is). Absent on every other card.
   */
  older_releases?: OlderRelease[];
};

export type OlderRelease = {
  title: string;
  /** Link to the release (at the fragment's second if the fragment has one). */
  url: string;
  published_at: string;
  firmware_min: string | null;
  firmware_max: string | null;
};

/**
 * SPEC015 / T4 — `external_id` does not reach the result, so the repo is deduced from the source URL:
 * `https://github.com/owner/repo/releases/...` is a release of `owner/repo`. The README (`https://github.com/owner/repo`)
 * is not a release and keeps its own card.
 */
const RELEASE_URL = /^https:\/\/github\.com\/([^/?#]+)\/([^/?#]+)\/releases(?:[/?#]|$)/i;

export function releaseRepo(r: Pick<SearchResult, "source_kind" | "source_url">): string | null {
  if (r.source_kind !== "github") return null;
  const m = RELEASE_URL.exec(r.source_url);
  return m ? `${m[1]}/${m[2]}`.toLowerCase() : null;
}

const time = (iso: string) => {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
};

/**
 * Groups results by document (and releases of one repo into a single card, see `ResultGroup.older_releases`).
 * `relevancia`: cards by their best score (a release card by the best score of any of its releases).
 * `fecha`: cards by the `published_at` of their `best` result, newest first. Stable on ties.
 */
export function groupResults(results: SearchResult[], options: { order?: SearchOrder } = {}): ResultGroup[] {
  const order = options.order ?? "relevancia";
  const docs = groupDocuments(results);

  // Merge release documents of the same repo.
  type Card = { g: ResultGroup; sortScore: number };
  const cards: Card[] = [];
  const repoCards = new Map<string, ResultGroup[]>();
  const slots = new Map<string, number>(); // repo -> index in `cards`, to keep the first appearance
  for (const g of docs) {
    const repo = releaseRepo(g.best);
    if (!repo) {
      cards.push({ g, sortScore: g.best.score });
      continue;
    }
    const list = repoCards.get(repo);
    if (list) list.push(g);
    else {
      repoCards.set(repo, [g]);
      slots.set(repo, cards.length);
      cards.push({ g, sortScore: g.best.score }); // placeholder, replaced below
    }
  }
  for (const [repo, list] of repoCards) {
    const idx = slots.get(repo)!;
    if (list.length === 1) {
      cards[idx] = { g: list[0], sortScore: list[0].best.score };
      continue;
    }
    const newestFirst = list
      .map((g, i) => ({ g, i }))
      .sort((a, b) => time(b.g.best.published_at) - time(a.g.best.published_at) || a.i - b.i)
      .map((x) => x.g);
    const main = newestFirst.find((g) => g.firmwareMatch) ?? newestFirst[0];
    const older = newestFirst.filter((g) => g !== main);
    cards[idx] = {
      g: {
        ...main,
        key: `${repo}#releases`,
        older_releases: older.map((g) => ({
          title: g.best.title,
          url: g.best.url_at ?? g.best.source_url,
          published_at: g.best.published_at,
          firmware_min: g.best.firmware_min,
          firmware_max: g.best.firmware_max,
        })),
      },
      sortScore: Math.max(...list.map((g) => g.best.score)),
    };
  }

  const key = (c: Card) => (order === "fecha" ? time(c.g.best.published_at) : c.sortScore);
  return cards
    .map((c, i) => ({ c, i }))
    .sort((a, b) => key(b.c) - key(a.c) || a.i - b.i)
    .map((x) => x.c.g);
}

const isTranscript = (r: SearchResult) => r.source_kind === "youtube_transcript";

/**
 * Groups results by source URL, so a video and its transcript are one card (SPEC009 / D4, the same as
 * `search_sources` counts them). Cards ordered by their best fragment (stable on ties).
 */
function groupDocuments(results: SearchResult[]): ResultGroup[] {
  const byKey = new Map<string, SearchResult[]>();
  for (const r of results) {
    const list = byKey.get(r.source_url);
    if (list) list.push(r);
    else byKey.set(r.source_url, [r]);
  }
  const groups: ResultGroup[] = [];
  for (const [key, list] of byKey) {
    const byScore = list.map((r, i) => ({ r, i })).sort((a, b) => b.r.score - a.r.score || a.i - b.i).map((x) => x.r);
    const byMinute = byScore.filter(isTranscript).sort((a, b) => (a.start_seconds ?? Infinity) - (b.start_seconds ?? Infinity));
    const fragments = [...byScore.filter((r) => !isTranscript(r)), ...byMinute];
    groups.push({ key, best: byScore[0], fragments, firmwareMatch: list.every((f) => f.firmware_match) });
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
