/** SPEC011 — Pure helpers of the firmware section of the panel. */
import { format } from "../firmware";

const madrid = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" });

/** Today as YYYY-MM-DD in Europe/Madrid. */
export const todayMadrid = (now: Date = new Date()) => madrid.format(now);

/** `date` minus `days`, both as YYYY-MM-DD. */
export function minusDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
}

/** An entry is stale when it was verified before today − staleAfterDays. */
export const isStale = (verifiedAt: string, today: string, staleAfterDays: number) => verifiedAt < minusDays(today, staleAfterDays);

/** "13.60", "7.00 – 13.60" or "13.60 en adelante" (null max). */
export function formatRange(min: number | null, max: number | null): string {
  if (min === null && max === null) return "sin rango";
  if (min === null) return `hasta ${format(max as number)}`;
  if (max === null) return `${format(min)} en adelante`;
  return min === max ? format(min) : `${format(min)} – ${format(max)}`;
}

// ---- what a signal proposes (SPEC032) ---------------------------------------------------------

/** A firmware range: no minimum is "from the start" and no maximum "and later". */
export type FirmwareRange = { firmware_min: number | null; firmware_max: number | null };

const FIRST_FIRMWARE = 1;
const cents = (v: number) => Math.round(v * 100);

/**
 * Whether no firmware fits between `low` and `high` (`high` > `low`). There is no list of published versions, so
 * the only safe answer is that they are one hundredth apart: anything further may hide a version (10.01 between
 * 10.00 and 10.20, 7.61 between 7.60 and 8.00) and is left to "Editar antes".
 */
const follows = (low: number, high: number) => cents(high) - cents(low) <= 1;

/** D4 — Joining both ranges would claim firmwares that neither of them declares. */
export function hasFirmwareGap(a: FirmwareRange, b: FirmwareRange): boolean {
  const apart = (low: number | null, high: number | null) => low !== null && high !== null && cents(high) > cents(low) && !follows(low, high);
  return apart(a.firmware_max, b.firmware_min) || apart(b.firmware_max, a.firmware_min);
}

/** D3 — From the lowest minimum to the highest maximum; an open end wins. */
export function joinRanges(a: FirmwareRange, b: FirmwareRange): FirmwareRange {
  const max = a.firmware_max === null || b.firmware_max === null ? null : Math.max(a.firmware_max, b.firmware_max);
  const min = a.firmware_min === null || b.firmware_min === null ? null : Math.min(a.firmware_min, b.firmware_min);
  // Open at both ends is every firmware, and an entry needs one of the two: it starts at the first one.
  return { firmware_min: min === null && max === null ? FIRST_FIRMWARE : min, firmware_max: max };
}

/**
 * The range that applying a signal to an entry proposes. It never takes firmwares away: with a gap it stays as
 * the matrix has it. A legacy "patched" entry lists no firmware that works, so the signal's range replaces it.
 */
export function signalProposal(entry: FirmwareRange & { state: string }, signal: FirmwareRange): FirmwareRange & { gap: boolean } {
  if (entry.state === "patched") {
    return { firmware_min: signal.firmware_min ?? entry.firmware_min, firmware_max: signal.firmware_max, gap: false };
  }
  if (hasFirmwareGap(entry, signal)) return { firmware_min: entry.firmware_min, firmware_max: entry.firmware_max, gap: true };
  return { ...joinRanges(entry, signal), gap: false };
}

/** What the form shows for the signal a link names, by what the matrix and the view hold now. */
export type SignalPrefill<S> =
  | { kind: "gone" }
  | { kind: "gap"; signal: S }
  | ({ kind: "apply"; signal: S; source_url: string } & FirmwareRange);

/**
 * SPEC032 / RF3 — "gone" (no longer pending) and "gap" leave what is stored; "apply" widens the range and takes
 * the signal as source (only an https one). Nothing of the link but the signal it names is used.
 */
export function signalPrefill<S extends FirmwareRange & { source_url: string }>(
  entry: FirmwareRange & { state: string; source_url: string },
  signals: readonly S[],
  linkSource: string | undefined,
): SignalPrefill<S> {
  const signal = signals.find((s) => s.source_url === linkSource);
  if (!signal) return { kind: "gone" };
  const { firmware_min, firmware_max, gap } = signalProposal(entry, signal);
  if (gap) return { kind: "gap", signal };
  const source_url = signal.source_url.startsWith("https://") ? signal.source_url : entry.source_url;
  return { kind: "apply", signal, firmware_min, firmware_max, source_url };
}

/** URL of "Editar antes": opens the entry form for a signal (RF5). It only names it: see `signalPrefill`. */
export function applyHref(signal: { entry_id: string; source_url: string }): string {
  const params = new URLSearchParams({ editar: signal.entry_id, fuente: signal.source_url });
  return `/admin/firmware?${params.toString()}#editar`;
}

/** Columns of `Detected`. */
export const DETECTED_COLUMNS =
  "repo_full_name, name, kind, firmware_min, firmware_max, source_url, published_at, firmware_source, document_id, origin, kind_label, kind_order, latest_release_tag, latest_release_at, from_latest_release";

/** A row of the `radar_detected` view (SPEC023). `origin: "none"` has no range, URL or date. */
export type Detected = {
  repo_full_name: string;
  name: string;
  /** Slug of the repo category. */
  kind: string;
  firmware_min: number | null;
  firmware_max: number | null;
  source_url: string | null;
  published_at: string | null;
  firmware_source: string | null;
  document_id: string | null;
  origin: "release" | "readme" | "none";
  kind_label: string;
  kind_order: number;
  latest_release_tag: string | null;
  latest_release_at: string | null;
  /** Only for `origin: "release"`: whether the range comes from the latest release. */
  from_latest_release: boolean | null;
};

export const releaseHref = (repoFullName: string, tag: string) => `https://github.com/${repoFullName}/releases/tag/${encodeURIComponent(tag)}`;

/** Id of a matrix entry derived from the repo name, in kebab-case (the convention of the existing entries: "kstuff-ng"). */
export function entryIdFromRepo(repoFullName: string, taken: readonly string[] = []): string {
  const id = kebab(repoFullName.split("/")[1] ?? repoFullName);
  // Forks share the repo name: add the owner when the id is already in the matrix.
  return taken.includes(id) ? kebab(repoFullName) : id;
}

function kebab(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

/**
 * URL of the "Confirmar" / "Añadir a la matriz" links: opens the new-entry form prefilled (RF4). The
 * admin reviews it and saves with the usual action, so nothing is saved by following the link.
 * Without a range, min/max are left out and the admin completes them; a missing limit is sent empty. The source
 * falls back to the repo page.
 */
export function confirmHref(d: Detected, takenIds: readonly string[] = []): string {
  const params = new URLSearchParams({
    nuevo: entryIdFromRepo(d.repo_full_name, takenIds),
    nombre: d.name,
    tipo: d.kind,
    repo: d.repo_full_name,
    fuente: d.source_url ?? `https://github.com/${d.repo_full_name}`,
  });
  if (d.firmware_min !== null || d.firmware_max !== null) {
    params.set("min", d.firmware_min === null ? "" : format(d.firmware_min));
    params.set("max", d.firmware_max === null ? "" : format(d.firmware_max));
  }
  return `/admin/firmware?${params.toString()}#editar`;
}

/** URL params of the new-entry form and the form field each one fills. */
export const NEW_ENTRY_PARAMS = {
  nuevo: "id",
  nombre: "name",
  tipo: "kind",
  repo: "repo_full_name",
  min: "firmware_min",
  max: "firmware_max",
  estado: "state",
  verificado: "verified_at",
  fuente: "source_url",
  notas: "notes",
} as const;

/** URL that reopens the new-entry form with the submitted values, after a validation or database error. */
export function newEntryHref(field: (name: string) => string): string {
  const params = new URLSearchParams();
  for (const [param, name] of Object.entries(NEW_ENTRY_PARAMS)) params.set(param, field(name).slice(0, 1000));
  return `/admin/firmware?${params.toString()}`;
}

/**
 * SPEC021 / RF5 — URL that reopens the edit form of an entry with what was typed, after a rejected save.
 * It names its entry, and `escrito` tells it apart from a link that prefills the form with a signal.
 */
export function rejectedEditHref(id: string, field: (name: string) => string): string {
  const params = new URLSearchParams({ editar: id, escrito: "1" });
  for (const [param, name] of Object.entries(NEW_ENTRY_PARAMS)) if (param !== "nuevo") params.set(param, field(name).slice(0, 1000));
  return `/admin/firmware?${params.toString()}`;
}

type EditableField = Exclude<(typeof NEW_ENTRY_PARAMS)[keyof typeof NEW_ENTRY_PARAMS], "id">;

/** The typed values of a rejected edit, by form field; `null` for any other URL. */
export function rejectedEditValues(params: Record<string, string | string[] | undefined>): Record<EditableField, string> | null {
  if (params.escrito === undefined || params.error === undefined) return null;
  const values = {} as Record<EditableField, string>;
  for (const [param, name] of Object.entries(NEW_ENTRY_PARAMS)) {
    if (name === "id") continue;
    const value = params[param];
    values[name] = ((Array.isArray(value) ? value[0] : value) ?? "").slice(0, 1000);
  }
  return values;
}

/** What brings a dismissed proposal back: dismissals are stored per document (SPEC017 / D5, D7). */
export const dismissalNote = (hasRange: boolean) =>
  hasRange
    ? "Solo volverá a proponerse si otra release declara un rango."
    : "Solo volverá a proponerse si una release o el README llegan a declarar un rango.";
