/** SPEC017 — Pure helpers for the auto-detected radar (no I/O, safe to unit test). */
import { formatRange, KIND_LABELS, type Kind } from "./radar";

/** A row of `firmware_detected_radar(fw)`. Never counted as verified compatibility (domain rule 3). */
export type DetectedEntry = {
  repo_full_name: string;
  name: string;
  kind: Kind;
  firmware_min: number | null;
  firmware_max: number | null;
  source_url: string;
  published_at: string | null;
  firmware_source: string | null;
  origin: "release" | "readme";
  kind_order: number;
};

/** A row of `firmware_unranged_radar()`: a followed repo with no firmware range anywhere. */
export type UnrangedEntry = {
  repo_full_name: string;
  name: string;
  kind: Kind;
  kind_order: number;
};

export type KindGroup<T> = { kind: Kind; label: string; items: T[] };

const KIND_ORDER: Kind[] = ["exploit", "hen", "payload"];

/** Groups rows by kind, in the order exploit, HEN, payload (unknown kinds are dropped). */
export function groupByKind<T extends { kind: Kind }>(rows: T[]): KindGroup<T>[] {
  return KIND_ORDER.map((kind) => ({ kind, label: KIND_LABELS[kind], items: rows.filter((r) => r.kind === kind) })).filter(
    (g) => g.items.length > 0,
  );
}

/** "Firmware 9.00–10.01", plus "(según el README)" when the range comes from the README. */
export function detectedRangeLabel(entry: Pick<DetectedEntry, "firmware_min" | "firmware_max" | "origin">): string {
  const range = `Firmware ${formatRange(entry.firmware_min, entry.firmware_max)}`;
  return entry.origin === "readme" ? `${range} (según el README)` : range;
}

/** What the source link is: the release or the README. */
export const detectedSourceLabel = (origin: DetectedEntry["origin"]) => (origin === "readme" ? "README" : "release");

/** GitHub URL of a followed repo, from `owner/repo` (only the repo page, never a download). */
export const repoUrl = (fullName: string) => `https://github.com/${fullName}`;
