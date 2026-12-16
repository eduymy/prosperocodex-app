/** SPEC004 — Pure helpers for the firmware radar (no I/O, safe to unit test). */
import { format, InvalidFirmwareError, parse } from "./firmware";

export const KIND_LABELS = { exploit: "Exploits", hen: "HEN", payload: "Payloads" } as const;
export type Kind = keyof typeof KIND_LABELS;
const KINDS = Object.keys(KIND_LABELS) as Kind[];

export const STATE_LABELS = { works: "Funciona", partial: "Parcial", patched: "Parcheado" } as const;
export type State = keyof typeof STATE_LABELS;

export type FirmwareInfo = {
  latest_firmware: number;
  latest_source_url: string;
  latest_verified_at: string;
  stale_after_days: number;
};

/** A row of `firmware_radar(fw)`. */
export type RadarEntry = {
  id: string;
  name: string;
  kind: Kind;
  repo_full_name: string | null;
  firmware_min: number;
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

export type RadarGroup = { kind: Kind; label: string; items: RadarEntry[] };

export type Radar = {
  fw: string;
  latestFirmware: string;
  staleAfterDays: number;
  status: "ok" | "empty" | "beyond_latest";
  groups: RadarGroup[];
  patched: RadarEntry[];
  signals: Signal[];
  /** Payloads/HEN listed but no verified exploit covers this version. */
  missingExploit: boolean;
};

/** "13.6" → "13.60"; anything that is not a firmware version → null. */
export function normalizeVersion(input: string | string[] | null | undefined): string | null {
  const value = Array.isArray(input) ? input[0] : input;
  if (typeof value !== "string") return null;
  try {
    return format(parse(value));
  } catch (error) {
    if (error instanceof InvalidFirmwareError) return null;
    throw error;
  }
}

export const firmwarePath = (fw: string) => `/firmware/${fw}`;

export function formatRange(min: number | null, max: number | null): string {
  if (min === null) return max === null ? "cualquier versión" : `hasta ${format(max)}`;
  return max === null ? `${format(min)} en adelante` : `${format(min)}–${format(max)}`;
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
  const groups = KINDS.map((kind) => ({
    kind,
    label: KIND_LABELS[kind],
    items: active.filter((e) => e.kind === kind),
  })).filter((g) => g.items.length > 0);

  const shown = new Set(entries.map((e) => e.id));
  return {
    ...base,
    status: active.length > 0 ? "ok" : "empty",
    groups,
    patched,
    signals: signals
      .filter((s) => shown.has(s.entry_id))
      .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at)),
    missingExploit: active.length > 0 && !active.some((e) => e.kind === "exploit"),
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
    return `Ningún exploit verificado cubre ${radar.fw}: estas herramientas necesitan uno para cargarse.`;
  }
  return null;
}

export const staleWarning = (days: number) =>
  `Dato con más de ${days} días: puede estar desfasado.`;

/** Chips for the quick selector: every range bound in the matrix, ascending and unique. */
export function quickVersions(ranges: { firmware_min: number; firmware_max: number | null }[]): string[] {
  const values = new Set<number>();
  for (const r of ranges) {
    values.add(r.firmware_min);
    if (r.firmware_max !== null) values.add(r.firmware_max);
  }
  return [...values].sort((a, b) => a - b).map(format);
}
