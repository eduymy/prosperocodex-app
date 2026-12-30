/**
 * SPEC020 / RF5, D5 — Pure logic of the four firmware queues: what a direct "Confirmar" or "Aplicar" saves,
 * the fingerprint of what the screen showed, when a confirmation can be undone and the messages.
 * The values are the ones the matrix form would be prefilled with, so both ways save the same.
 */
import { format } from "../firmware";
import { entryIdFromRepo, formatRange, signalProposal, type Detected, type FirmwareRange } from "./firmware";
import { queuePath, UNDO_WINDOW_MS, type ReturnSlug } from "./review";
import type { State } from "../radar";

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
  kind: string;
  repo_full_name: string | null;
  firmware_min: number | null;
  firmware_max: number | null;
  /** As stored: an old row may still be "patched", which the form no longer saves. */
  state: State;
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

/** The entry after applying a signal: the range widened by it (SPEC032 / D3), its source, verified today. */
export function signalEntryFields(
  entry: MatrixRow,
  signal: FirmwareRange & { source_url: string },
  today: string,
): EntryFieldValues {
  const proposal = signalProposal(entry, signal);
  return {
    id: entry.id,
    name: entry.name,
    kind: entry.kind,
    repo_full_name: entry.repo_full_name ?? "",
    ...range(proposal.firmware_min, proposal.firmware_max),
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

/** A pending signal as the matrix and its form need it. Lists of them come newest first. */
export type SignalRef = { entry_id: string; source_url: string; published_at: string | null };

export const reverifyBlocked = (count: number) =>
  `${pendingSignalsText(count)}: ${count === 1 ? "revísala" : "revísalas"} antes de reverificar. No se ha guardado nada.`;

export const ENTRY_GONE = "La entrada ya no existe. No se ha guardado nada.";

export const ENTRY_CHANGED =
  "La entrada ha cambiado desde que abriste el formulario. No se ha guardado nada: compara lo que escribiste con lo que hay ahora en la matriz.";

/** Whether saving this verification date takes the signal out of the view (`firmware_signals` compares with midnight UTC). */
const hiddenBy = (verifiedAt: string) => {
  const limit = Date.parse(`${verifiedAt}T00:00:00Z`);
  return (s: { published_at: string | null }) => s.published_at !== null && Date.parse(s.published_at) <= limit;
};

export const NEW_SIGNALS =
  "Han llegado señales nuevas mientras editabas y dejarían de verse al guardar. No se ha guardado nada: míralas antes, están en el aviso del formulario.";

/** SPEC021 / RF2 — Signals a save would hide although the form never showed them (`shown`: their URLs). */
export const unseenHiddenSignals = <T extends { source_url: string; published_at: string | null }>(signals: readonly T[], shown: readonly string[], verifiedAt: string): T[] =>
  signals.filter(hiddenBy(verifiedAt)).filter((s) => !shown.includes(s.source_url));

/**
 * SPEC021 / D2 — What the edit form says about the pending signals of the entry (newest first), or null.
 * A save only hides the ones published before the verification date it stores (midnight UTC, as the view
 * `firmware_signals` compares), so the count depends on the date the form comes with. `appliedUrl` is the
 * signal the form is prefilled with: saving applies it, so it is not lost.
 */
export function editSignalsWarning<T extends SignalRef>(signals: readonly T[], verifiedAt: string, appliedUrl?: string): { text: string; link: string; newest: T } | null {
  const pending = signals.filter((s) => s.source_url !== appliedUrl);
  if (!pending.length) return null;
  const hidden = pending.filter(hiddenBy(verifiedAt)).length;
  const date = verifiedAt.split("-").reverse().join("-");
  const text = hidden
    ? `Si guardas con la fecha de verificación que viene puesta (${date}, en «Más campos»), ${
        hidden === 1 ? "1 señal pendiente dejará de verse" : `${hidden} señales pendientes dejarán de verse`
      } sin haberse revisado.`
    : `${pendingSignalsText(pending.length)}. ${
        pending.length === 1 ? "Dejará" : "Cada una dejará"
      } de verse si guardas una fecha de verificación posterior a su publicación (en «Más campos»).`;
  // With the newest one being applied, the one left to link is not "the most recent".
  const link =
    pending.length === signals.length
      ? "Revisa antes la señal más reciente"
      : pending.length === 1
        ? "Ver la otra señal pendiente"
        : "Ver las otras señales pendientes";
  return { text, link, newest: pending[0] };
}

export const GAP_SIGNAL =
  "Entre el rango de la matriz y el de la release puede haber versiones que ninguno declara. No se ha guardado nada: usa «Editar antes» o descarta la señal.";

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

export const confirmedMessage = (name: string, min: number | null, max: number | null) => `Confirmado: ${name} (${formatRange(min, max)}).`;
export const appliedMessage = (name: string, min: number | null, max: number | null) => `Señal aplicada: ${name} queda en ${formatRange(min, max)}.`;
export const reverifiedMessage = (name: string) => `Reverificada hoy: ${name}.`;

/** Errors (validation or database) about a field folded under "Más campos": the block must be open. */
export const isMoreFieldsError = (error: string | null | undefined) =>
  !!error && /^(Identificador|Nombre|Tipo|Repositorio|Fecha de verificación|Notas|Ya existe)/.test(error);

/** `href` of the matrix form, marked to come back to the queue after saving. */
export function fromQueue(href: string, queue: ReturnSlug, returnTo: string): string {
  const [url, hash] = href.split("#");
  const extra = new URLSearchParams({ cola: queue, volver: returnTo });
  return `${url}&${extra}${hash ? `#${hash}` : ""}`;
}

/** Where "Cancelar" goes: only a URL of that queue is followed. */
export const backToQueue = (queue: ReturnSlug, returnTo: string) =>
  returnTo === queuePath(queue) || returnTo.startsWith(`${queuePath(queue)}?`) ? returnTo : queuePath(queue);
