/**
 * SPEC030 / RF2, RF3 — Pure logic of the bulk list of candidates (/admin/repos): what is sent to
 * `admin_approve_batch`, what each result means and what the page says afterwards.
 */
import { parseIds, text, type Result } from "./validation";

/** Candidates per page of the bulk lists (RF3). */
export const BATCH_PAGE_SIZE = 25;

/** Why a candidate waits instead of being in the queue (`github_candidates.held_reason`). */
export function heldReasonText(reason: string | null, minStars: number | null): string {
  if (reason === "stars") return minStars === null ? "Pocas estrellas" : `Pocas estrellas (menos de ${minStars})`;
  if (reason === "lure") return "Posible cebo";
  return "Sin datos todavía";
}

export const LURE_WARNING = "Posible cebo: frase típica de repos con malware. Revísalo en GitHub antes de aprobarlo.";

export type BatchAction = "approve" | "ignore" | "undo";
export const batchAction = (value: string): "approve" | "ignore" | null => (value === "approve" || value === "ignore" ? value : null);

type Form = { get(name: string): FormDataEntryValue | null; getAll(name: string): FormDataEntryValue[] };

/** The ticked candidates (`id`), at most one page of them. */
export function parseSelection(form: Form): Result<string[]> {
  const ids = parseIds(form);
  if (!ids.ok) return ids;
  return ids.value.length > 100 ? { ok: false, error: "Selección: máximo 100 candidatos a la vez" } : ids;
}

export const categoryField = (id: string) => `category_${id}`;

/** Splits the ticked candidates into those with a category (`items`) and those without one (`missing`). */
export function approveItems(form: Form, ids: readonly string[], validSlugs: readonly string[]) {
  const items: { id: string; category: string }[] = [];
  const missing: string[] = [];
  for (const id of ids) {
    const category = text(form, categoryField(id));
    if (validSlugs.includes(category)) items.push({ id, category });
    else missing.push(id);
  }
  return { items, missing };
}

const FAILURES: Record<string, string> = {
  no_category: "no tiene categoría elegida",
  invalid_category: "su categoría ya no está disponible",
  already_resolved: "ya estaba resuelto",
  sensitive: "es sensible y se decide de uno en uno",
  not_found: "ya no existe",
  changed: "se ha vuelto a decidir después, así que se deja como está",
};
export const failureText = (code: string) => FAILURES[code] ?? "no se ha podido cambiar";

/** Result code of each action that counts as done. */
const DONE: Record<BatchAction, string> = { approve: "approved", ignore: "ignored", undo: "reopened" };

export type BatchRow = { batch_id?: string | null; candidate_id: string; full_name: string | null; result: string };
export type Failure = { name: string; code: string };

export function readRows(action: BatchAction, rows: readonly BatchRow[]) {
  const failed: Failure[] = rows
    .filter((r) => r.result !== DONE[action])
    .map((r) => ({ name: r.full_name ?? "Un candidato", code: r.result }));
  return { done: rows.length - failed.length, batchId: rows.find((r) => r.batch_id)?.batch_id ?? null, failed };
}

/** What the form had, to put it back when something was not done. */
export type KeptForm = { selected: string[]; categories: Record<string, string>; reason: string; other: string };

export function keptForm(form: Form & { entries(): IterableIterator<[string, FormDataEntryValue]> }, selected: string[]): KeptForm {
  const categories: Record<string, string> = {};
  for (const [name, value] of form.entries()) {
    if (name.startsWith("category_") && typeof value === "string" && value) categories[name.slice("category_".length)] = value;
  }
  return { selected, categories, reason: text(form, "reason_choice"), other: text(form, "reason_other").slice(0, 300) };
}

export type BatchReport = {
  nonce: string;
  action: BatchAction;
  done: number;
  batchId: string | null;
  failed: Failure[];
  /** Why nothing was done at all (validation or database). */
  error?: string;
  keep?: KeptForm;
};

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** First line of the report. */
export function batchSummary({ action, done, failed, error }: Pick<BatchReport, "action" | "done" | "failed" | "error">): string {
  if (error) return error;
  if (action === "undo") {
    if (done === 0) return "No se ha deshecho nada.";
    return `Lote deshecho: ${count(done, "candidato vuelve", "candidatos vuelven")} a como ${done === 1 ? "estaba" : "estaban"}.`;
  }
  const [one, many] = action === "approve" ? ["aprobado", "aprobados"] : ["ignorado", "ignorados"];
  const head = done === 0 ? `No se ha ${one} ninguno` : count(done, `candidato ${one}`, `candidatos ${many}`);
  const tail = failed.length > 0 ? `; ${count(failed.length, "no se ha podido", "no se han podido")}` : "";
  const later = action === "approve" && done > 0 ? " Se ingerirán en la próxima sincronización de GitHub." : "";
  return `${head}${tail}.${later}`;
}

/**
 * SPEC031 / RF3 — Why a candidate is marked as sensitive, from what was stored: the topics that found it
 * and the mark of the catalog. The settings may have changed since, so it can be unknown.
 */
export function sensitiveReason(matchedBy: readonly string[], sensitiveTopics: readonly string[], fromCatalog: boolean): string {
  const topics = matchedBy.flatMap((m) => (m.startsWith("topic:") && sensitiveTopics.includes(m.slice(6)) ? [m.slice(6)] : []));
  const why = [
    ...(topics.length > 0 ? [`lo encontró un tema sensible del descubrimiento (${topics.join(", ")})`] : []),
    ...(fromCatalog ? ["en un catálogo es de una categoría sensible o usa un término sensible"] : []),
  ];
  return why.length > 0 ? `Es sensible porque ${why.join(" y porque ")}.` : "Se marcó como sensible al descubrirlo; con los ajustes de hoy no consta el motivo.";
}
