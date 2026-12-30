/**
 * SPEC029 / RF1, RF2 — Pure logic of the list of what does not reach the latest firmware
 * (/admin/revisar/sin-soporte): what "Sigue sin soporte" sends to `admin_keep_firmware_batch`, what each
 * result means and what the page says afterwards.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { format } from "../firmware";
import type { Entry } from "../../components/admin/firmware/types";
import { text, type Result } from "./validation";

/** A row of the view `firmware_review_queue`. */
export type ReviewRow = Pick<Entry, "id" | "name" | "kind" | "repo_full_name" | "firmware_min" | "state" | "source_url" | "verified_at"> & {
  firmware_max: number;
  kind_label: string;
  latest_firmware: number;
  latest_release_tag: string | null;
  latest_release_at: string | null;
  latest_release_url: string | null;
};

export const REVIEW_COLUMNS =
  "id, name, kind, kind_label, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at, latest_firmware, latest_release_tag, latest_release_at, latest_release_url";

/** Most entries `admin_keep_firmware_batch` takes at once. */
export const KEEP_LIMIT = 100;

/** Field with the maximum the page showed for an entry. */
export const maxField = (id: string) => `max_${id}`;

/** Consecutive rows of the same category, in the order they come (the query sorts them). */
export function groupByCategory<T extends { kind: string; kind_label: string }>(rows: readonly T[]) {
  const groups: { kind: string; label: string; rows: T[] }[] = [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (last?.kind === row.kind) last.rows.push(row);
    else groups.push({ kind: row.kind, label: row.kind_label, rows: [row] });
  }
  return groups;
}

type Form = { get(name: string): FormDataEntryValue | null; getAll(name: string): FormDataEntryValue[] };

const VERSION = /^\d{1,3}(\.\d{1,2})?$/;
const ENTRY_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const RELOAD = "Selección: la lista no es válida. Recarga la página.";

/** The ticked entries (`item`), with the latest firmware (`seen`) and the maximums the page showed. */
export function parseKeep(form: Form): Result<{ seen: number; items: { id: string; firmware_max: number }[] }> {
  const ids = [...new Set(form.getAll("item").filter((v): v is string => typeof v === "string"))];
  if (ids.length === 0) return { ok: false, error: "Selección: marca al menos una herramienta." };
  if (ids.length > KEEP_LIMIT) return { ok: false, error: `Selección: máximo ${KEEP_LIMIT} a la vez.` };
  const seen = text(form, "seen");
  if (!VERSION.test(seen)) return { ok: false, error: RELOAD };
  const items: { id: string; firmware_max: number }[] = [];
  for (const id of ids) {
    const max = text(form, maxField(id));
    if (!ENTRY_ID.test(id) || !VERSION.test(max)) return { ok: false, error: RELOAD };
    items.push({ id, firmware_max: Number(max) });
  }
  return { ok: true, value: { seen: Number(seen), items } };
}

export type KeepRow = { batch_id?: string | null; entry_id: string; name: string | null; result: string };
export type KeepAction = "keep" | "undo";

export type KeepReport = {
  nonce: string;
  action: KeepAction;
  done: number;
  batchId: string | null;
  failed: { name: string; code: string }[];
  /** Why nothing was done at all (validation or database). */
  error?: string;
  /** What was ticked, to put it back. */
  keep?: { selected: string[] };
};

/** Result code of each action that counts as done. */
const DONE: Record<KeepAction, string> = { keep: "kept", undo: "reopened" };

export function readKeepRows(action: KeepAction, rows: readonly KeepRow[]) {
  const failed = rows.filter((r) => r.result !== DONE[action]).map((r) => ({ name: r.name ?? r.entry_id, code: r.result }));
  return { done: rows.length - failed.length, batchId: rows.find((r) => r.batch_id)?.batch_id ?? null, failed };
}

const FAILURES: Record<KeepAction, Record<string, string>> = {
  keep: {
    already_resolved: "ya estaba marcada como «Sigue sin soporte»",
    changed: "su firmware máximo ha cambiado desde que se mostró la lista y no se ha marcado",
    not_below: "ya llega al último firmware",
    not_found: "ya no existe en la matriz",
  },
  undo: {
    changed: "desde entonces ha cambiado su máximo o el último firmware; la marca se ha quitado y la lista muestra cómo está ahora",
  },
};
export const keepFailureText = (action: KeepAction, code: string) => FAILURES[action][code] ?? "no se ha podido cambiar";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** First line of the report. */
export function keepSummary({ action, done, failed, error }: Pick<KeepReport, "action" | "done" | "failed" | "error">): string {
  if (error) return error;
  if (action === "undo") {
    if (done === 0 && failed.length === 0) return "Deshecho, pero no queda ninguna entrada que devolver a la lista.";
    const head = done === 0 ? "Deshecho" : `Deshecho: ${count(done, "herramienta vuelve", "herramientas vuelven")} a la lista`;
    return `${head}${failed.length > 0 ? `; ${count(failed.length, "había cambiado", "habían cambiado")}` : ""}.`;
  }
  const head = done === 0 ? "No se ha marcado ninguna" : `${count(done, "herramienta sigue", "herramientas siguen")} sin soporte y ${done === 1 ? "sale" : "salen"} de la lista hasta el siguiente firmware`;
  return `${head}${failed.length > 0 ? `; ${count(failed.length, "no se ha podido marcar", "no se han podido marcar")}` : ""}.`;
}

/** A decision that still holds (`firmware_reviews`). */
export type KeptRow = {
  batch_id: string;
  entry_id: string;
  name: string;
  reviewed_at: string;
  firmware_max: number;
  firmware_compat: { firmware_max: number | null } | null;
};

/** One group per batch, in the order they come: what "Deshacer" brings back at once. */
export function groupKept(rows: readonly Pick<KeptRow, "batch_id" | "name" | "reviewed_at">[]) {
  const batches = new Map<string, { id: string; at: string; names: string[] }>();
  for (const row of rows) {
    const batch = batches.get(row.batch_id);
    if (batch) batch.names.push(row.name);
    else batches.set(row.batch_id, { id: row.batch_id, at: row.reviewed_at, names: [row.name] });
  }
  return [...batches.values()];
}

/** SQLSTATE `FW003`: the latest firmware is not the one the page showed. */
export const LATEST_CHANGED_CODE = "FW003";
export const latestChangedText = (latest: number | null) =>
  `El último firmware ha cambiado mientras mirabas la lista${latest === null ? "" : `: ahora es ${format(latest)}`}. No se ha guardado nada: revisa la lista y vuelve a marcar.`;

/** Errcodes of `admin_undo_firmware_batch` that a retry cannot fix. */
export const UNDO_KEEP_ERRORS: Record<string, string> = {
  P0002: "Ya no se puede deshacer: el lote no existe (sus entradas se han borrado).",
  "55000": "El lote ya estaba deshecho.",
};

/**
 * How many entries are in the list; `null` when it cannot be read (for example, before its migration).
 * PostgREST answers a HEAD to a missing view without an error and without a count.
 */
export async function countUnsupported(supabase: SupabaseClient): Promise<number | null> {
  try {
    const { count, error } = await supabase.from("firmware_review_queue").select("id", { count: "exact", head: true });
    return error ? null : (count ?? null);
  } catch {
    return null;
  }
}
