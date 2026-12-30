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

export type CardSpan = 4 | 6;

/**
 * Columns (of 12, on wide screens) of each featured card (SPEC026). The first two are large when the rest
 * then fills rows of three; with 3 or 6 cards all have the same size, and a last row of two is split in halves.
 */
export function cardSpans(count: number): CardSpan[] {
  const big = count % 3 === 0 ? 0 : Math.min(2, count);
  const halves = (count - big) % 3 === 2 ? 2 : 0;
  return Array.from({ length: count }, (_, i) => (i < big || i >= count - halves ? 6 : 4));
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
