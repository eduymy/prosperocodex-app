/** SPEC012 / RF10 — Pure transformation of a radar into the rows of the visual matrix (no I/O). */
import { format, inRange, parse } from "./firmware";
import { formatRange, STATE_LABELS, type Radar, type RadarEntry, type VerifiedState } from "./radar";

/** One tool in the matrix: a firmware range with its state, source and freshness. */
/** Height of one bar row of the matrix chart, in px. Shared with the loading placeholder so the chart does not shift the page. */
export const MATRIX_ROW_HEIGHT = 46;
/** Height of the chart box for `rows` rows (rows plus the axis and the reference-line label). */
export const matrixChartHeight = (rows: number) => rows * MATRIX_ROW_HEIGHT + 48;

export type MatrixRow = {
  id: string;
  name: string;
  state: VerifiedState;
  stateLabel: string;
  /** Range start drawn on the axis; without a minimum ("up to") it is the axis start. */
  min: number;
  /** Range end drawn on the axis; for an open range it is the axis end. */
  max: number;
  /** `firmware_max = null`: "and later". */
  openEnded: boolean;
  rangeLabel: string;
  /** Whether the consulted version falls inside the range. */
  coversFw: boolean;
  sourceUrl: string;
  verifiedAt: string;
  stale: boolean;
};

export type MatrixData = {
  fw: number;
  fwLabel: string;
  axisMin: number;
  axisMax: number;
  /** Whole-number ticks, at most 5, so the axis labels never overlap on narrow screens. */
  ticks: number[];
  rows: MatrixRow[];
};

/** First PS5 firmware: where the axis starts when some range has no minimum ("up to X"). */
const FIRST_FIRMWARE = 1;

const STATE_ORDER: Record<VerifiedState, number> = { works: 0, partial: 1 };

/** The entries of the radar's groups: a `patched` row is never drawn nor counted (SPEC028 / D10). */
const verifiedEntries = (radar: Radar) =>
  radar.groups
    .flatMap((g) => g.items)
    .filter((e): e is RadarEntry & { state: VerifiedState } => e.state !== "patched");

/** Rows sorted by state (works, then to confirm) and then by name; null when there is nothing to draw. */
export function buildMatrix(radar: Radar): MatrixData | null {
  const entries = verifiedEntries(radar);
  if (entries.length === 0) return null;

  const fw = parse(radar.fw);
  const latest = parse(radar.latestFirmware);
  const closedEnds = entries.map((e) => e.firmware_max).filter((m): m is number => m !== null);
  const mins = entries.map((e) => e.firmware_min ?? FIRST_FIRMWARE);
  const axisMin = Math.floor(Math.min(fw, ...mins, ...closedEnds));
  const axisMax = Math.ceil(Math.max(fw, latest, ...closedEnds));

  const rows = entries
    .map<MatrixRow>((e) => ({
      id: e.id,
      name: e.name,
      state: e.state,
      stateLabel: STATE_LABELS[e.state],
      min: e.firmware_min ?? axisMin,
      max: e.firmware_max ?? axisMax,
      openEnded: e.firmware_max === null,
      rangeLabel: formatRange(e.firmware_min, e.firmware_max),
      coversFw: inRange(fw, e.firmware_min, e.firmware_max),
      sourceUrl: e.source_url,
      verifiedAt: e.verified_at,
      stale: e.stale,
    }))
    .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || a.name.localeCompare(b.name, "es"));

  const max = Math.max(axisMax, axisMin + 1);
  const step = Math.max(1, Math.ceil((max - axisMin) / 4));
  const ticks: number[] = [];
  for (let t = axisMin; t <= max; t += step) ticks.push(t);
  return { fw, fwLabel: format(fw), axisMin, axisMax: max, ticks, rows };
}

/** Counts per state for the summary of a version. */
export function countByState(radar: Radar): Record<VerifiedState, number> {
  const counts: Record<VerifiedState, number> = { works: 0, partial: 0 };
  for (const e of verifiedEntries(radar)) counts[e.state] += 1;
  return counts;
}
