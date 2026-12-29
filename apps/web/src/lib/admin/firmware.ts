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

/** URL of the "Aplicar" link: opens the entry form filled with the signal (RF5). Min/max are sent only when known; an empty `max` means "en adelante". */
export function applyHref(signal: { entry_id: string; firmware_min: number | null; firmware_max: number | null; source_url: string }): string {
  const params = new URLSearchParams({ editar: signal.entry_id });
  if (signal.firmware_min !== null) params.set("min", format(signal.firmware_min));
  params.set("max", signal.firmware_max === null ? "" : format(signal.firmware_max));
  params.set("fuente", signal.source_url);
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
