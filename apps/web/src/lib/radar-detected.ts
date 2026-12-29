/** SPEC017 / SPEC023 — Pure helpers for the auto-detected radar (no I/O, safe to unit test). */
import { formatRange, type CategoryRef, type ReleaseRef } from "./radar";

export { groupByKind, repoUrl } from "./radar";

/** A row of `radar_detected_for(fw)`. Never counted as verified compatibility (domain rule 3). */
export type DetectedEntry = CategoryRef &
  ReleaseRef & {
    repo_full_name: string;
    name: string;
    firmware_min: number | null;
    firmware_max: number | null;
    source_url: string;
    published_at: string | null;
    firmware_source: string | null;
    origin: "release" | "readme";
    /** Whether the range comes from the latest release; null when it comes from the README. */
    from_latest_release: boolean | null;
  };

/** A row of `radar_unranged()`: a followed repo with no firmware range anywhere. */
export type UnrangedEntry = CategoryRef &
  ReleaseRef & {
    repo_full_name: string;
    name: string;
  };

type SourceFields = Pick<DetectedEntry, "origin" | "from_latest_release" | "latest_release_tag">;

/** The range comes from a release that is not the latest one (only meaningful if there is a latest one). */
const fromEarlierRelease = (entry: SourceFields) =>
  entry.origin === "release" && entry.from_latest_release === false && entry.latest_release_tag !== null;

/** "Firmware 9.00–10.01", saying when the range comes from the README or from an earlier release. */
export function detectedRangeLabel(entry: SourceFields & Pick<DetectedEntry, "firmware_min" | "firmware_max">): string {
  const range = `Firmware ${formatRange(entry.firmware_min, entry.firmware_max)}`;
  if (entry.origin === "readme") return `${range} (según el README)`;
  return fromEarlierRelease(entry) ? `${range} (según una release anterior)` : range;
}

/** What the firmware source link is. */
export function detectedSourceLabel(entry: SourceFields): string {
  if (entry.origin === "readme") return "README";
  if (fromEarlierRelease(entry)) return "release anterior";
  return entry.from_latest_release ? "última release" : "release";
}
