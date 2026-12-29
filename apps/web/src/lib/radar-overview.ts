/** SPEC013 / RF3 — Pure summary of the verified matrix per firmware version (no I/O). */
import { format, inRange } from "./firmware";
import type { State } from "./radar";

/** A row of `firmware_compat`, as much of it as the overview needs. */
export type OverviewEntry = {
  id: string;
  name: string;
  firmware_min: number | null;
  firmware_max: number | null;
  state: State;
  verified_at: string;
};

/** How many verified tools cover one firmware version. `verified` = works + partial. */
export type CoverageRow = {
  version: string;
  works: number;
  partial: number;
  patched: number;
  verified: number;
};

export type Overview = {
  /** Newest version first. */
  rows: CoverageRow[];
  /** Largest `verified` of any row (at least 1), the scale of the bars. */
  maxVerified: number;
  /** Tools in the matrix. */
  total: number;
  /** Latest `verified_at` in the matrix, or null when it is empty. */
  lastVerifiedAt: string | null;
};

/**
 * One row per range bound of the matrix (and the latest published firmware), up to the latest: that is
 * where the coverage can change. Bounds above `latest` are ignored, like the radar does.
 */
export function buildOverview(entries: OverviewEntry[], latest: number): Overview {
  const points = new Set<number>([latest]);
  for (const e of entries) {
    if (e.firmware_min !== null && e.firmware_min <= latest) points.add(e.firmware_min);
    if (e.firmware_max !== null && e.firmware_max <= latest) points.add(e.firmware_max);
  }
  const rows = [...points]
    .sort((a, b) => b - a)
    .map<CoverageRow>((fw) => {
      const covering = entries.filter((e) => inRange(fw, e.firmware_min, e.firmware_max));
      const count = (state: State) => covering.filter((e) => e.state === state).length;
      const works = count("works");
      const partial = count("partial");
      return { version: format(fw), works, partial, patched: count("patched"), verified: works + partial };
    });
  const lastVerifiedAt = entries.reduce<string | null>(
    (acc, e) => (acc === null || e.verified_at > acc ? e.verified_at : acc),
    null,
  );
  return {
    rows,
    maxVerified: Math.max(1, ...rows.map((r) => r.verified)),
    total: entries.length,
    lastVerifiedAt,
  };
}
