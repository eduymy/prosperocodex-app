/** SPEC004 — Pure helpers for the firmware radar (no I/O, safe to unit test). */
import { format, inRange, InvalidFirmwareError, parse } from "./firmware";
import { readFirmwareInput } from "./firmware-input";

export const KIND_LABELS = { exploit: "Exploits", hen: "HEN", payload: "Payloads" } as const;
export type Kind = keyof typeof KIND_LABELS;

/** Categories whose tools are loaded through an exploit; for the rest the warning would not be true. */
const NEEDS_EXPLOIT = ["hen", "payload"];

/**
 * SPEC028 / D10 — The database and the API keep three values; the web only offers two. A `patched`
 * row that may remain is never shown as working.
 */
export const STATE_LABELS = { works: "Funciona", partial: "Por confirmar", patched: "Sin soporte" } as const;
export type State = keyof typeof STATE_LABELS;
/** The states a verified tool can have: what the panel saves and what adds up as covering a version. */
export const VERIFIED_STATES = ["works", "partial"] as const satisfies readonly State[];
export type VerifiedState = (typeof VERIFIED_STATES)[number];

export type FirmwareInfo = {
  latest_firmware: number;
  latest_source_url: string;
  latest_verified_at: string;
  stale_after_days: number;
};

/** Category of a radar row (SPEC023 / D1): slug, label and order come from the database. */
export type CategoryRef = { kind: string; kind_label: string; kind_order: number };

/** Latest stable release of a row's repo (SPEC023 / D4); null tag: no releases. */
export type ReleaseRef = { latest_release_tag: string | null; latest_release_at: string | null };

/** A row of `radar_verified(fw)`. */
export type RadarEntry = CategoryRef & ReleaseRef & {
  id: string;
  name: string;
  repo_full_name: string | null;
  /** Null: "up to `firmware_max`" (SPEC023 / D5). */
  firmware_min: number | null;
  firmware_max: number | null;
  state: State;
  source_url: string;
  verified_at: string;
  notes: string | null;
  stale: boolean;
};

/** A row of `firmware_signals`. */
export type Signal = {
  entry_id: string;
  repo: string;
  title: string | null;
  source_url: string;
  published_at: string;
  firmware_min: number | null;
  firmware_max: number | null;
};

export type KindGroup<T> = { kind: string; label: string; items: T[] };
export type RadarGroup = KindGroup<RadarEntry>;

/** Groups rows by category, in the order of the database (`kind_order`); rows keep their order. */
export function groupByKind<T extends CategoryRef>(rows: T[]): KindGroup<T>[] {
  const groups = new Map<string, KindGroup<T> & { order: number }>();
  for (const row of rows) {
    const group = groups.get(row.kind);
    if (group) group.items.push(row);
    else groups.set(row.kind, { kind: row.kind, label: row.kind_label, order: row.kind_order, items: [row] });
  }
  return [...groups.values()]
    .sort((a, b) => a.order - b.order || a.kind.localeCompare(b.kind))
    .map(({ kind, label, items }) => ({ kind, label, items }));
}

export type Radar = {
  fw: string;
  latestFirmware: string;
  staleAfterDays: number;
  status: "ok" | "empty" | "beyond_latest";
  groups: RadarGroup[];
  patched: RadarEntry[];
  signals: Signal[];
  /** HEN or payloads listed but no verified exploit covers this version. */
  missingExploit: boolean;
};

/** "13.6" → "13.60", and the console code too (SPEC027); anything that is not a firmware version → null. */
export function normalizeVersion(input: string | string[] | null | undefined): string | null {
  const value = Array.isArray(input) ? input[0] : input;
  if (typeof value !== "string") return null;
  try {
    return format(parse(readFirmwareInput(value)));
  } catch (error) {
    if (error instanceof InvalidFirmwareError) return null;
    throw error;
  }
}

export const firmwarePath = (fw: string) => `/firmware/${fw}`;

/** A range of the matrix; null min: "up to", null max: "and later". */
export type FirmwareRange = { firmware_min: number | null; firmware_max: number | null };

/** GitHub URL of a followed repo, from `owner/repo` (only the repo page, never a download). */
export const repoUrl = (fullName: string) => `https://github.com/${fullName}`;

/** GitHub page of one release; the tag is encoded (it may hold "/", "#" or spaces). */
export const releaseUrl = (fullName: string, tag: string) =>
  `${repoUrl(fullName)}/releases/tag/${encodeURIComponent(tag)}`;

export function formatRange(min: number | null, max: number | null): string {
  if (min === null) return max === null ? "cualquier versión" : `hasta ${format(max)}`;
  return max === null ? `${format(min)} en adelante` : `${format(min)}–${format(max)}`;
}

// ---- SPEC028: closed line of a category and tools without support -----------------------------

/** Names shown in the closed line of a category (D2). */
export const SUMMARY_NAMES = 3;

export type CategorySummary = {
  count: number;
  /** The first names, in the order of the list. */
  names: string[];
  /** How many are not named. */
  more: number;
  /** D3: what is visible with the category closed. */
  toConfirm: number;
  stale: number;
};

/** SPEC028 / D2, D3 — What a closed category says about its tools. */
export function summarizeCategory(items: Pick<RadarEntry, "name" | "state" | "stale">[]): CategorySummary {
  const names = items.slice(0, SUMMARY_NAMES).map((i) => i.name);
  return {
    count: items.length,
    names,
    more: items.length - names.length,
    toConfirm: items.filter((i) => i.state === "partial").length,
    stale: items.filter((i) => i.stale).length,
  };
}

/** A tool of the whole matrix (`firmware_compat` with its category), whatever the version. */
export type MatrixTool = CategoryRef & FirmwareRange & {
  id: string;
  name: string;
  repo_full_name: string | null;
  state: State;
  source_url: string;
  verified_at: string;
};

export type UnsupportedTool = MatrixTool & {
  /** Versions in which it works, as text. */
  rangeLabel: string;
};

export type Unsupported = { total: number; groups: KindGroup<UnsupportedTool>[] };

/**
 * SPEC028 / D11, RF6 — The tools of the matrix that do not cover `fw`, by category. It is the complement
 * of the verified list, so both add up to the matrix: a `patched` row is always here, and its range is
 * not shown as versions where it works. Nothing beyond the latest published firmware.
 */
export function buildUnsupported(fw: string, latest: number, matrix: MatrixTool[]): Unsupported {
  const version = parse(fw);
  if (version > latest) return { total: 0, groups: [] };
  const items = matrix
    .filter((t) => t.state === "patched" || !inRange(version, t.firmware_min, t.firmware_max))
    .map<UnsupportedTool>((t) => ({
      ...t,
      rangeLabel: t.state === "patched" ? "sin versiones confirmadas" : formatRange(t.firmware_min, t.firmware_max),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  return { total: items.length, groups: groupByKind(items) };
}

export function buildRadar(
  fw: string,
  info: FirmwareInfo,
  entries: RadarEntry[],
  signals: Signal[],
): Radar {
  const latestFirmware = format(info.latest_firmware);
  const base = { fw, latestFirmware, staleAfterDays: info.stale_after_days };

  if (parse(fw) > info.latest_firmware) {
    return { ...base, status: "beyond_latest", groups: [], patched: [], signals: [], missingExploit: false };
  }

  const active = entries.filter((e) => e.state !== "patched");
  const patched = entries.filter((e) => e.state === "patched");
  const groups = groupByKind(active);

  const shown = new Set(entries.map((e) => e.id));
  return {
    ...base,
    status: active.length > 0 ? "ok" : "empty",
    groups,
    patched,
    signals: signals
      .filter((s) => shown.has(s.entry_id))
      .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at)),
    missingExploit:
      active.some((e) => NEEDS_EXPLOIT.includes(e.kind)) && !active.some((e) => e.kind === "exploit"),
  };
}

export function statusMessage(radar: Radar): string | null {
  if (radar.status === "beyond_latest") {
    return `Ese firmware aún no existe o no está verificado (el último publicado es ${radar.latestFirmware}).`;
  }
  if (radar.status === "empty") {
    return `Ninguna herramienta verificada funciona en ${radar.fw} a fecha de hoy.`;
  }
  if (radar.missingExploit) {
    return `Ningún exploit verificado cubre ${radar.fw}: los HEN y payloads de la lista necesitan uno para cargarse.`;
  }
  return null;
}

export const staleWarning = (days: number) =>
  `Dato con más de ${days} días: puede estar desfasado.`;

/** Chips for the quick selector: every range bound in the matrix, ascending and unique. */
export function quickVersions(ranges: FirmwareRange[]): string[] {
  const values = new Set<number>();
  for (const r of ranges) {
    if (r.firmware_min !== null) values.add(r.firmware_min);
    if (r.firmware_max !== null) values.add(r.firmware_max);
  }
  return [...values].sort((a, b) => a - b).map(format);
}
