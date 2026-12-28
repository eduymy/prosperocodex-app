/**
 * SPEC020 / RF5, D5 — Pure logic of the four firmware queues: what a direct "Confirmar" or "Aplicar" saves,
 * the fingerprint of what the screen showed, when a confirmation can be undone and the messages.
 * The values are the ones the matrix form would be prefilled with, so both ways save the same.
 */
import { format } from "../firmware";
import { entryIdFromRepo, formatRange, type Detected } from "./firmware";
import { queuePath, UNDO_WINDOW_MS, type QueueSlug } from "./review";
import type { FIRMWARE_KINDS, FIRMWARE_STATES } from "./validation";

/** Fields of the matrix form, as strings: they go through `parseFirmwareEntry` like a submitted form. */
export type EntryFieldValues = {
  id: string;
  name: string;
  kind: string;
  repo_full_name: string;
  firmware_min: string;
  firmware_max: string;
  state: string;
  source_url: string;
  verified_at: string;
  notes: string;
};

/** A row of `firmware_compat`. */
export type MatrixRow = {
  id: string;
  name: string;
  kind: (typeof FIRMWARE_KINDS)[number];
  repo_full_name: string | null;
  firmware_min: number;
  firmware_max: number | null;
  state: (typeof FIRMWARE_STATES)[number];
  source_url: string;
  verified_at: string;
  notes: string | null;
};

export function fieldsForm(fields: EntryFieldValues): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return form;
}

const range = (min: number | null, max: number | null) => ({
  firmware_min: min === null ? "" : format(min),
  firmware_max: max === null ? "" : format(max),
});

/** New entry of something detected (or of a repo without range, with empty min and max). */
export function detectedEntryFields(d: Detected, takenIds: readonly string[], today: string): EntryFieldValues {
  return {
    id: entryIdFromRepo(d.repo_full_name, takenIds),
    name: d.name.slice(0, 100),
    kind: d.kind,
    repo_full_name: d.repo_full_name,
    ...range(d.firmware_min, d.firmware_max),
    state: "works",
    source_url: d.source_url ?? `https://github.com/${d.repo_full_name}`,
    verified_at: today,
    notes: "",
  };
}

const isHttps = (url: string) => {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
};

/** The entry after applying a signal: its range (a missing minimum keeps the current one), its source, verified today. */
export function signalEntryFields(
  entry: MatrixRow,
  signal: { firmware_min: number | null; firmware_max: number | null; source_url: string },
  today: string,
): EntryFieldValues {
  return {
    id: entry.id,
    name: entry.name,
    kind: entry.kind,
    repo_full_name: entry.repo_full_name ?? "",
    ...range(signal.firmware_min ?? entry.firmware_min, signal.firmware_max),
    state: entry.state,
    source_url: isHttps(signal.source_url) ? signal.source_url : entry.source_url,
    verified_at: today,
    notes: entry.notes ?? "",
  };
}

// ---- fingerprints of what was shown ----------------------------------------------------------

export const detectedFingerprint = (d: Detected, entryId: string) =>
  JSON.stringify([d.repo_full_name, entryId, d.name, d.kind, d.firmware_min, d.firmware_max, d.document_id, d.source_url]);

const entryPrint = (e: MatrixRow) => [e.id, e.firmware_min, e.firmware_max, e.state, e.source_url, e.verified_at];

export const signalFingerprint = (entry: MatrixRow, s: { source_url: string; firmware_min: number | null; firmware_max: number | null }) =>
  JSON.stringify([...entryPrint(entry), s.source_url, s.firmware_min, s.firmware_max]);

export const entryFingerprint = (entry: MatrixRow) => JSON.stringify(entryPrint(entry));

/**
 * Everything a save of the matrix form would overwrite, hashed (FNV-1a) to keep the hidden field short:
 * the form of a queue sends it, so an entry changed since the form was opened is not overwritten.
 */
export function editFingerprint(e: MatrixRow): string {
  const text = JSON.stringify([e.id, e.name, e.kind, e.repo_full_name, e.firmware_min, e.firmware_max, e.state, e.source_url, e.verified_at, e.notes]);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16);
}

// ---- pending signals of an entry -------------------------------------------------------------

/*
 * `firmware_signals` only holds releases published after `verified_at`: moving that date forward hides
 * the pending ones, so nothing may move it while there is one that has not been looked at.
 */

/** The newest pending signal of the same entry published after this one, if any. */
export function newerSignal<T extends { entry_id: string; published_at: string | null }>(signal: T, all: readonly T[]): T | null {
  let newest: T | null = null;
  for (const other of all) {
    if (other.entry_id !== signal.entry_id) continue;
    if ((other.published_at ?? "") > ((newest ?? signal).published_at ?? "")) newest = other;
  }
  return newest;
}

export const pendingSignalsText = (count: number) => (count === 1 ? "Tiene 1 señal pendiente" : `Tiene ${count} señales pendientes`);

export const NEWER_SIGNAL = "Hay una señal más reciente de esta entrada pendiente: revísala antes. No se ha guardado nada.";

/** Reason of the dismissal that closes a signal the view still returns after applying it. */
export const appliedReason = (today: string) => `Aplicada a la matriz (${today.split("-").reverse().join("-")})`;

/** Notice after applying: how many older signals went with it and whether the applied one is still pending. */
export function applyResultMessage(base: string, result: { closedOlder: number; stillPending: boolean | null }): string {
  const older =
    result.closedOlder === 0 ? "" : result.closedOlder === 1 ? " Se ha cerrado también 1 señal anterior." : ` Se han cerrado también ${result.closedOlder} señales anteriores.`;
  const warning =
    result.stillPending === null
      ? " No se ha podido comprobar si la señal ha quedado cerrada: revisa la cola."
      : result.stillPending
        ? " La señal sigue pendiente porque no se ha podido cerrar: descártala desde la cola."
        : "";
  return `${base}${older}${warning}`;
}

/** The queue item the decision started from, carried in `return_to`. */
export function returnItem(returnTo: string): string | null {
  try {
    return new URL(returnTo, "http://local").searchParams.get("item");
  } catch {
    return null;
  }
}

// ---- undo of a confirmation ------------------------------------------------------------------

/**
 * The undo identifiers come from the URL, so the database decides: the last audited change of the entry is
 * its creation by this user, recent, and the row has not been written since (`updated_at` and the audit
 * timestamp of an insert are the same `now()`).
 */
export function canUndoEntry(
  row: { repo_full_name: string | null; updated_at: string } | null,
  lastChange: { action: string; user_id: string | null; at: string } | null,
  context: { userId: string; repo: string; now: number },
): boolean {
  if (!row || !lastChange) return false;
  return (
    row.repo_full_name?.toLowerCase() === context.repo.toLowerCase() &&
    lastChange.action === "insert" &&
    lastChange.user_id === context.userId &&
    lastChange.at === row.updated_at &&
    context.now - Date.parse(lastChange.at) <= UNDO_WINDOW_MS
  );
}

// ---- messages and links ----------------------------------------------------------------------

export const GONE = "Ya no está pendiente: otro cambio lo ha resuelto. No se ha guardado nada.";
export const CHANGED = "Ha cambiado desde que se mostró la pantalla. No se ha guardado nada: revisa los datos y decide de nuevo.";
export const CANNOT_UNDO =
  "No se puede deshacer: la entrada ya no existe, se ha modificado o la creaste hace más de una hora. Revísala en Firmware.";

export const DUPLICATE_ID = "Identificador: ya existe una entrada con ese identificador en la matriz.";
export const CANNOT_RESTORE = "Desde aquí solo se deshace lo que has descartado tú en la última hora. Restáuralo en Firmware, en Descartes.";

export const confirmedMessage = (name: string, min: number, max: number | null) => `Confirmado: ${name} (${formatRange(min, max)}).`;
export const appliedMessage = (name: string, min: number, max: number | null) => `Señal aplicada: ${name} queda en ${formatRange(min, max)}.`;
export const reverifiedMessage = (name: string) => `Reverificada hoy: ${name}.`;

/** Errors (validation or database) about a field folded under "Más campos": the block must be open. */
export const isMoreFieldsError = (error: string | null | undefined) =>
  !!error && /^(Identificador|Nombre|Tipo|Repositorio|Fecha de verificación|Notas|Ya existe)/.test(error);

/** `href` of the matrix form, marked to come back to the queue after saving. */
export function fromQueue(href: string, queue: QueueSlug, returnTo: string): string {
  const [url, hash] = href.split("#");
  const extra = new URLSearchParams({ cola: queue, volver: returnTo });
  return `${url}&${extra}${hash ? `#${hash}` : ""}`;
}

/** Where "Cancelar" goes: only a URL of that queue is followed. */
export const backToQueue = (queue: QueueSlug, returnTo: string) =>
  returnTo === queuePath(queue) || returnTo.startsWith(`${queuePath(queue)}?`) ? returnTo : queuePath(queue);
