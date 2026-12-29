import type { ReactNode } from "react";

/** Links inside a line of text: the padding widens the hit area without moving the text (≥ 24 px). */
export const textLinkClass =
  "rounded-sm py-1.5 underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Repo name of a row: a full-height target. */
export const nameLinkClass =
  "inline-flex min-h-10 min-w-0 items-center gap-1 rounded-sm font-medium underline-offset-4 outline-none wrap-anywhere hover:underline focus-visible:ring-2 focus-visible:ring-ring";

/** Bordered list of rows. It is a container, so rows use columns only when there is room for them. */
export const rowListClass = "@container flex flex-col divide-y rounded-lg border";

type Props = { title: ReactNode; badge: ReactNode; firmware: ReactNode; release: ReactNode; extra?: ReactNode };

/**
 * One project of the radar (SPEC023 / T9): name and state, firmware with its own source, and latest
 * release. Stacked on narrow containers, three columns on wide ones, so dozens of projects stay scannable.
 */
export function RadarRow({ title, badge, firmware, release, extra }: Props) {
  return (
    <li className="grid gap-x-4 gap-y-1 px-3 py-2 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.2fr)] @2xl:items-center">
      <div className="flex flex-wrap items-center justify-between gap-x-2 @2xl:flex-col @2xl:items-start @2xl:justify-center @2xl:gap-0">
        {title}
        {badge}
      </div>
      <div className="min-w-0">{firmware}</div>
      <div className="min-w-0">{release}</div>
      {extra && <div className="flex min-w-0 flex-col gap-1 @2xl:col-span-3">{extra}</div>}
    </li>
  );
}
