/** SPEC013 / RF3, SPEC028 / RF1 — Pure summary of the verified matrix per firmware version (no I/O). */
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

// ---- SPEC028 / D4–D6: the versions in tiers ---------------------------------------------------

/** From this major on, each one is its own tier. */
const FIRST_SINGLE_MAJOR = 13;
/** Older majors, grouped (D4): `[lowest, highest]`, newest first. */
const OLD_TIERS = [[10, 12], [7, 9], [4, 6], [1, 3]] as const;

export type Tier = {
  /** "14" or "10-12": key and anchor of the tier. */
  id: string;
  /** "14.x" or "10.x–12.x". */
  label: string;
  /** Newest version first. */
  rows: CoverageRow[];
  minVerified: number;
  maxVerified: number;
  /** "13–16", or "28" when it does not vary (D5). */
  countLabel: string;
  /** Common scale of the bars: the tools of the matrix (at least 1). */
  scale: number;
  open: boolean;
  /** The consulted version, when it is one of the rows. */
  marked: string | null;
};

function tierOf(version: string): { id: string; label: string } {
  const major = Math.floor(Number(version));
  if (major >= FIRST_SINGLE_MAJOR) return { id: `${major}`, label: `${major}.x` };
  const [from, to] = OLD_TIERS.find(([lowest]) => major >= lowest) ?? OLD_TIERS[OLD_TIERS.length - 1];
  return { id: `${from}-${to}`, label: `${from}.x–${to}.x` };
}

/**
 * The rows of the overview grouped by tier, newest first; a tier without versions does not exist. One
 * tier is open: the one of the consulted version `fw` ("13.60"), or the one of the latest firmware when
 * nothing is consulted or `fw` falls in a tier that does not exist.
 */
export function buildTiers(overview: Overview, fw: string | null): Tier[] {
  const groups = new Map<string, { label: string; rows: CoverageRow[] }>();
  for (const row of overview.rows) {
    const { id, label } = tierOf(row.version);
    const group = groups.get(id);
    if (group) group.rows.push(row);
    else groups.set(id, { label, rows: [row] });
  }
  // The rows come newest first and stop at the latest firmware, so the first tier is the latest one.
  const consulted = fw === null ? null : tierOf(fw).id;
  const openId = consulted !== null && groups.has(consulted) ? consulted : [...groups.keys()][0];
  return [...groups].map(([id, { label, rows }]) => {
    const counts = rows.map((r) => r.verified);
    const minVerified = Math.min(...counts);
    const maxVerified = Math.max(...counts);
    return {
      id,
      label,
      rows,
      minVerified,
      maxVerified,
      countLabel: minVerified === maxVerified ? `${maxVerified}` : `${minVerified}–${maxVerified}`,
      scale: Math.max(1, overview.total),
      open: id === openId,
      marked: rows.some((r) => r.version === fw) ? fw : null,
    };
  });
}
