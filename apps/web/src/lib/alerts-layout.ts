import type { StatusTone } from "./status";

/** Tone of each alert type for the badge (SPEC012 / RF11). The label always travels with it: never colour alone. */
export const ALERT_TONE = {
  warning: "danger",
  firmware: "warning",
  patch: "warning",
  exploit: "success",
  dns: "neutral",
  new_app: "success",
  release: "neutral",
  video: "neutral",
} as const satisfies Record<string, StatusTone>;

/** A score at or above this share of the best score in the shown list makes a "featured" (wider) card. */
export const FEATURED_RATIO = 0.7;

/** Columns of the Bento Grid at the `md` (2) and `lg` (4) breakpoints; one column on mobile. */
export const BENTO_COLUMNS = { md: 2, lg: 4 } as const;

/** Which alerts are featured: those whose `alertScore` is close to the best one of the list. */
export function featuredFlags(scores: number[]): boolean[] {
  const max = Math.max(0, ...scores);
  return scores.map((s) => max > 0 && s >= max * FEATURED_RATIO);
}

/**
 * Column spans that fill every row of a `cols`-wide grid with no holes, keeping DOM order = visual order
 * (no `grid-auto-flow: dense`). An item that does not fit in what is left of the row stretches the previous
 * one, and the last row stretches its last item.
 */
export function packSpans(wanted: number[], cols: number): number[] {
  const spans = wanted.map((w) => Math.max(1, Math.min(w, cols)));
  let used = 0;
  let last = -1;
  spans.forEach((span, i) => {
    if (used + span > cols) {
      if (last >= 0) spans[last] += cols - used;
      used = 0;
    }
    used += span;
    last = i;
    if (used === cols) used = 0;
  });
  if (used > 0 && last >= 0) spans[last] += cols - used;
  return spans;
}

export type BentoItem = { featured: boolean; md: number; lg: number };

/**
 * Size of each card from the importance the loader already computes (`alertScore`): featured ones take
 * 2 of 4 columns on `lg`; on `md` every card takes one of two columns, so there is no hierarchy by width there.
 */
export function bentoLayout(scores: number[]): BentoItem[] {
  const featured = featuredFlags(scores);
  const lg = packSpans(
    featured.map((f) => (f ? 2 : 1)),
    BENTO_COLUMNS.lg,
  );
  const md = packSpans(
    featured.map(() => 1),
    BENTO_COLUMNS.md,
  );
  return featured.map((f, i) => ({ featured: f, md: md[i], lg: lg[i] }));
}

/** Level of the image cascade of a card (same names as `ImageLevel` of app-image.ts, plus the generated cover). */
export type CardImageKind = "video" | "icon" | "social" | "generated";

/**
 * When the image goes in a side column instead of on top, in terms of the width of the card itself
 * (CSS container queries, so it holds for any span of the grid): `always` (home preview) or `wide`, from
 * 40 rem (a card that spans three or four columns, or two on `md`).
 */
export type RowFrom = "always" | "wide";

export type CardImageLayout = {
  rowFrom: RowFrom;
  /** CSS `aspect-ratio` of the image box when it is on top. It grows to fill the row, so no card has a gap. */
  aspect: string;
  /** Ratio from 28 rem of card width (a card that spans two or more columns), when it differs. Keeps the row short. */
  aspectWide?: string;
};

/**
 * How the image of an alert card is laid out (SPEC013 / RF5). On top, the box has the ratio of its image
 * and absorbs any height the row adds (`grow` + `object-cover`), so a card never has an empty strip between
 * the title and the source, and a row that mixes icons, covers and photos stays even. Only the wide cards
 * (40 rem) put the image beside the text. A side column in a narrow card was tried and dropped: it squeezed
 * the badge ("App homebrew nueva" in 3 lines) and left the text column empty when a neighbour made the row tall.
 * `compact` (home preview) is always a side column to keep the cards low.
 */
export function cardImageLayout(kind: CardImageKind, compact: boolean): CardImageLayout {
  if (compact) return { rowFrom: "always", aspect: "auto" };
  if (kind === "video") return { rowFrom: "wide", aspect: "16 / 9" };
  if (kind === "social") return { rowFrom: "wide", aspect: "2 / 1", aspectWide: "3 / 1" };
  if (kind === "icon") return { rowFrom: "wide", aspect: "5 / 2" };
  return { rowFrom: "wide", aspect: "21 / 9" };
}

const VIDEO_ID = /^[\w-]{11}$/;

/** Id of a YouTube video from its watch URL (or `youtu.be`); null for anything else. */
export function youtubeVideoId(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m)\./, "");
  const id = host === "youtu.be" ? u.pathname.slice(1) : host === "youtube.com" ? (u.searchParams.get("v") ?? "") : "";
  return VIDEO_ID.test(id) ? id : null;
}

/** 320x180 thumbnail on the YouTube image CDN (the only remote image host the site uses). */
export const youtubeThumbnail = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
