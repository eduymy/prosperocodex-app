"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { entryEditor } from "@/components/admin/firmware/entry-editor";
import type { EditorResult } from "@/components/admin/firmware/entry-dialog-form";
import { CACHE_TAGS } from "@/lib/cache-tags";
import { editorParams, rejectedParams } from "@/lib/admin/entry-dialog";
import { getCategories } from "@/lib/get-categories";
import { DETECTED_COLUMNS, dismissalNote, hasFirmwareGap, isStale, newEntryHref, rejectedEditHref, todayMadrid, type Detected } from "@/lib/admin/firmware";
import {
  appliedMessage,
  appliedReason,
  applyResultMessage,
  canUndoEntry,
  CANNOT_RESTORE,
  CANNOT_UNDO,
  CHANGED,
  confirmedMessage,
  detectedEntryFields,
  detectedFingerprint,
  editFingerprint,
  GAP_SIGNAL,
  NEW_SIGNALS,
  NEWER_SIGNAL,
  newerSignal,
  returnItem,
  DUPLICATE_ID,
  ENTRY_CHANGED,
  ENTRY_GONE,
  entryFingerprint,
  fieldsForm,
  fromQueue,
  GONE,
  reverifiedMessage,
  reverifyBlocked,
  signalEntryFields,
  signalFingerprint,
  unseenHiddenSignals,
  type MatrixRow,
} from "@/lib/admin/firmware-queue";
import { draftValues } from "@/lib/admin/form-draft";
import { clearQueueDraft, keepQueueDraft } from "@/lib/admin/queue-draft";
import {
  isOwnRecentDecision,
  isQueueSlug,
  isReturnSlug,
  parseUndoForm,
  queueErrorField,
  reviewDoneUrl,
  reviewErrorUrl,
  reviewUndoneUrl,
  signalKey,
  type ReturnSlug,
  type Undo,
} from "@/lib/admin/review";
import { parseDetectedDismissal, parseDetectedRestore, parseDismissal, parseFirmwareEntry, text } from "@/lib/admin/validation";
import { adminClient, back, CATEGORIES_ERROR, dbError, finish, invalid, returnTo } from "./shared";

/**
 * SPEC006 / RF11 — Server actions of the admin panel (firmware matrix, signals and detected). Every action checks the session (and the
 * database checks again through RLS), validates the form, writes with the user's client and
 * comes back to the page with a message in `?ok=` / `?error=`, so forms work without JS.
 */

// ---- firmware matrix (SPEC011 / RF8) ---------------------------------------------------------

const FIRMWARE = "/admin/firmware";
// Restoring deletes a row: if there was none, say so instead of claiming it was restored.
const NOT_DISMISSED = "Ese descarte ya no existe: se habrá restaurado antes. Recarga la página.";

const ENTRY_COLUMNS = "id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at, notes";

type Supabase = Awaited<ReturnType<typeof adminClient>>;

/** The queue that sent the form, if it did: its name comes from a hidden field. */
function queueOf(form: FormData): ReturnSlug | null {
  const value = text(form, "queue");
  return isReturnSlug(value) ? value : null;
}

/** Back to the queue with the error, or to the matrix for a form that is not from a queue. */
function fail(form: FormData, error: string): never {
  const queue = queueOf(form);
  if (queue) redirect(reviewErrorUrl(queue, text(form, "return_to"), error));
  back(FIRMWARE, { error });
}

/** A rejected dismissal keeps what was typed, so the queue can point at the reason. */
async function failReason(form: FormData, item: string, error: string): Promise<never> {
  if (queueOf(form)) await keepQueueDraft(item, { reason: [text(form, "reason")] }, error, queueErrorField(error));
  fail(form, error);
}

function done(queue: ReturnSlug, form: FormData, result: { ok: string; undo?: Undo; fixEntry?: string }): never {
  updateTag(CACHE_TAGS.radar);
  redirect(reviewDoneUrl(queue, text(form, "return_to"), result));
}

/**
 * Kinds a matrix entry may have: any category, also a disabled one. `null` if they cannot be read: each
 * action reports it in its own way, so neither the typed values nor the place in the queue are lost.
 */
async function kindSlugs(): Promise<string[] | null> {
  const r = await getCategories();
  return r.ok ? r.categories.map((c) => c.slug) : null;
}

type Read<T> = { row: T | null; error: string | null };

async function detectedRow(supabase: Supabase, repo: string): Promise<Read<Detected>> {
  const { data, error } = await supabase.from("radar_detected").select(DETECTED_COLUMNS).eq("repo_full_name", repo).limit(1);
  return { row: ((data ?? []) as Detected[])[0] ?? null, error: dbError(error) };
}

async function matrixRow(supabase: Supabase, id: string): Promise<Read<MatrixRow>> {
  const { data, error } = await supabase.from("firmware_compat").select(ENTRY_COLUMNS).eq("id", id).maybeSingle();
  return { row: data as MatrixRow | null, error: dbError(error) };
}

type PendingSignalRow = { entry_id: string; source_url: string; published_at: string | null; firmware_min: number | null; firmware_max: number | null };

async function entrySignals(supabase: Supabase, entryId: string): Promise<{ rows: PendingSignalRow[]; error: string | null }> {
  const { data, error } = await supabase
    .from("firmware_signals")
    .select("entry_id, source_url, published_at, firmware_min, firmware_max")
    .eq("entry_id", entryId);
  return { rows: (data ?? []) as PendingSignalRow[], error: dbError(error) };
}

/** A repeated identifier of the matrix names its field; anything else as in the other forms. */
const matrixError = (error: { message: string; code?: string } | null) => (error?.code === "23505" ? DUPLICATE_ID : dbError(error));

/** New entry or edit, from the matrix, from "Editar antes" of a queue or from the form of a repo without range. */
export async function saveFirmwareEntry(form: FormData) {
  await writeEntry(form, (path, error) => back(path, { error }));
}

/** SPEC029 / D6 — The form a link of the panel asks for, in its dialog, with what the matrix holds now. */
export async function openEntryEditor(href: string): Promise<EditorResult> {
  const supabase = await adminClient();
  return entryEditor(supabase, editorParams(String(href)), saveEntryInDialog);
}

/**
 * The same save as `saveFirmwareEntry`: a rejected one returns the form again. A successful one returns what was
 * saved, and `updateTag` makes the answer carry the page redrawn, without navigating. From a one-at-a-time queue
 * it redirects instead, so the queue moves on as with a save from the matrix page (SPEC031 / RF1).
 */
export async function saveEntryInDialog(form: FormData): Promise<EditorResult> {
  const queue = queueOf(form);
  const movesOn = queue !== null && isQueueSlug(queue);
  return (await writeEntry<EditorResult>(
    form,
    async (path, error) => {
      const editor = await entryEditor(await adminClient(), rejectedParams(path, error), saveEntryInDialog);
      // Without a form to show (entry gone, database down) the one on screen stays, with why it was rejected.
      return editor.form ? editor : { form: null, error };
    },
    movesOn
      ? undefined
      : (id, name) => {
          updateTag(CACHE_TAGS.radar);
          return { form: null, error: null, saved: { id, name } };
        },
  ))!;
}

/**
 * Validates and writes an entry. `rejected` says what happens to a refused save (`path`: the matrix form with
 * what was typed). Without `saved`, success redirects, so `undefined` is never seen by the caller.
 */
async function writeEntry<R>(
  form: FormData,
  rejected: (path: string, error: string) => R | Promise<R>,
  saved?: (id: string, name: string) => R,
): Promise<R | undefined> {
  const supabase = await adminClient();
  const kinds = await kindSlugs();
  const original = text(form, "original_id");
  const queue = queueOf(form);
  const returnPath = text(form, "return_to");
  // The form inside the "Sin rango" queue (the other queues send the admin to the matrix form).
  const inline = queue !== null && text(form, "inline") !== "";
  // A rejected save comes back with everything typed, new entry or edit.
  const typed = (name: string) => text(form, name);
  let path = original ? rejectedEditHref(original, typed) : newEntryHref(typed);
  if (queue) path = fromQueue(path, queue, returnPath);
  const reject = async (error: string): Promise<R> => {
    if (!inline) return rejected(path, error);
    await keepQueueDraft(text(form, "item"), draftValues(form), error, queueErrorField(error));
    redirect(reviewErrorUrl(queue, returnPath, error));
  };
  if (!kinds) return reject(CATEGORIES_ERROR);
  const r = parseFirmwareEntry(form, todayMadrid(), kinds);
  if (!r.ok) return reject(r.error);
  if (inline) {
    const { row, error } = await detectedRow(supabase, text(form, "item"));
    if (error) return reject(error);
    if (row?.origin !== "none") return reject(GONE);
  }
  // "Editar antes" of something detected: confirmed or dismissed meanwhile, there is nothing to add.
  if (queue === "detectado" && !original) {
    const item = returnItem(returnPath);
    const { row, error } = item ? await detectedRow(supabase, item) : { row: null, error: null };
    if (error) return reject(error);
    if (!row || row.origin === "none") return reject(GONE);
  }
  // An edit opened from a queue does not overwrite an entry that changed since the form was drawn.
  if (queue && original) {
    const { row, error } = await matrixRow(supabase, original);
    if (error) return reject(error);
    if (!row) return reject(ENTRY_GONE);
    if (editFingerprint(row) !== text(form, "fingerprint")) return reject(ENTRY_CHANGED);
  }
  const { id, ...rest } = r.value;
  // SPEC021 / RF2: the warning of the form only knows the signals there were when it was drawn.
  if (original) {
    const signals = await entrySignals(supabase, original);
    if (signals.error) return reject(signals.error);
    if (unseenHiddenSignals(signals.rows, form.getAll("shown_signal").map(String), rest.verified_at).length) return reject(NEW_SIGNALS);
  }
  const { data: written, error } = original
    ? await supabase.from("firmware_compat").update(rest).eq("id", original).select("id")
    : await supabase.from("firmware_compat").insert({ id, ...rest });
  // On a database error come back to the form so nothing typed is lost; on success go to the list or the queue.
  const message = matrixError(error);
  if (message) return reject(message);
  // Deleted in another tab: an update without rows is not an error for the database.
  if (original && !written?.length) return reject(ENTRY_GONE);
  if (saved) return saved(original || id, rest.name);
  if (!queue) await finish(FIRMWARE, null, original ? "Entrada actualizada." : "Entrada creada.", [CACHE_TAGS.radar]);
  else {
    if (inline) await clearQueueDraft();
    const ok = original ? `Entrada actualizada: ${rest.name}.` : confirmedMessage(rest.name, rest.firmware_min, rest.firmware_max);
    const undo: Undo | undefined =
      !original && rest.repo_full_name && (queue === "detectado" || queue === "sin-rango")
        ? { kind: "detected-entry", entryId: id, repo: rest.repo_full_name }
        : undefined;
    done(queue, form, { ok, undo, fixEntry: undo ? undefined : original || id });
  }
}

// ---- queues: direct decisions (SPEC020 / D5) -------------------------------------------------

/** "Confirmar": the values come from the database, the form only says what was shown. */
export async function confirmDetected(form: FormData) {
  const supabase = await adminClient();
  const { row: d, error: readError } = await detectedRow(supabase, text(form, "item"));
  if (readError) fail(form, readError);
  if (!d || d.origin === "none") fail(form, GONE);
  const taken = await supabase.from("firmware_compat").select("id");
  if (taken.error) fail(form, dbError(taken.error)!);
  const today = todayMadrid();
  const fields = detectedEntryFields(d, (taken.data as { id: string }[]).map((e) => e.id), today);
  if (text(form, "fingerprint") !== detectedFingerprint(d, fields.id)) fail(form, CHANGED);
  const kinds = await kindSlugs();
  if (!kinds) fail(form, CATEGORIES_ERROR);
  const r = parseFirmwareEntry(fieldsForm(fields), today, kinds);
  if (!r.ok) fail(form, `${r.error}. Usa «Editar antes».`);
  const { error } = await supabase.from("firmware_compat").insert(r.value);
  if (error) fail(form, `${matrixError(error)!.replace(/\.$/, "")}. Usa «Editar antes».`);
  done("detectado", form, {
    ok: confirmedMessage(r.value.name, r.value.firmware_min, r.value.firmware_max),
    undo: { kind: "detected-entry", entryId: r.value.id, repo: d.repo_full_name },
  });
}

/** "Aplicar": re-reads the signal and its entry, and writes only what applying changes. */
export async function applyFirmwareSignal(form: FormData) {
  const supabase = await adminClient();
  const entryId = text(form, "entry_id");
  const sourceUrl = text(form, "source_url");
  const before = await entrySignals(supabase, entryId);
  if (before.error) fail(form, before.error);
  const signal = before.rows.find((s) => s.source_url === sourceUrl);
  if (!signal) fail(form, GONE);
  // Applying moves `verified_at` to today, which would hide a newer one nobody has looked at.
  if (newerSignal(signal, before.rows)) fail(form, NEWER_SIGNAL);
  const { row: entry, error: entryError } = await matrixRow(supabase, entryId);
  if (entryError) fail(form, entryError);
  if (!entry) fail(form, GONE);
  if (text(form, "fingerprint") !== signalFingerprint(entry, signal)) fail(form, CHANGED);
  // SPEC032 / RF4: also from a screen that still offered "Aplicar". A "patched" entry is refused below.
  if (entry.state !== "patched" && hasFirmwareGap(entry, signal)) fail(form, GAP_SIGNAL);
  const today = todayMadrid();
  const kinds = await kindSlugs();
  if (!kinds) fail(form, CATEGORIES_ERROR);
  const r = parseFirmwareEntry(fieldsForm(signalEntryFields(entry, signal, today)), today, kinds);
  if (!r.ok) fail(form, `${r.error}. Usa «Editar antes».`);
  const { firmware_min, firmware_max, source_url, verified_at } = r.value;
  const { data: saved, error } = await supabase
    .from("firmware_compat")
    .update({ firmware_min, firmware_max, source_url, verified_at })
    .eq("id", entryId)
    .select("id");
  if (error) fail(form, dbError(error)!);
  if (!saved?.length) fail(form, GONE);

  // The view may still return it (published today, or without minimum): record it as resolved.
  const after = await entrySignals(supabase, entryId);
  let stillPending: boolean | null = after.error ? null : after.rows.some((s) => s.source_url === sourceUrl);
  if (stillPending) {
    const closed = await supabase.from("firmware_signal_dismissals").insert({ entry_id: entryId, source_url: sourceUrl, reason: appliedReason(today) });
    stillPending = !!closed.error && closed.error.code !== "23505";
  }
  const closedOlder = after.error ? 0 : before.rows.filter((s) => s.source_url !== sourceUrl && !after.rows.some((a) => a.source_url === s.source_url)).length;
  done("senales", form, { ok: applyResultMessage(appliedMessage(entry.name, firmware_min, firmware_max), { closedOlder, stillPending }), fixEntry: entry.id });
}

/** "Sigue igual": reverifies today the entry as it was shown. */
export async function confirmStaleEntry(form: FormData) {
  const supabase = await adminClient();
  const { row: entry, error: readError } = await matrixRow(supabase, text(form, "item"));
  if (readError) fail(form, readError);
  if (!entry) fail(form, GONE);
  // Resolved elsewhere (reverified or edited): it is not in the queue any more.
  const info = await supabase.from("firmware_info").select("stale_after_days").maybeSingle();
  if (info.error) fail(form, dbError(info.error)!);
  const staleDays = (info.data as { stale_after_days: number } | null)?.stale_after_days ?? 30;
  if (!isStale(entry.verified_at, todayMadrid(), staleDays)) fail(form, GONE);
  if (text(form, "fingerprint") !== entryFingerprint(entry)) fail(form, CHANGED);
  const signals = await entrySignals(supabase, entry.id);
  if (signals.error) fail(form, signals.error);
  if (signals.rows.length) fail(form, reverifyBlocked(signals.rows.length));
  const { error } = await supabase.from("firmware_compat").update({ verified_at: todayMadrid() }).eq("id", entry.id);
  if (error) fail(form, dbError(error)!);
  done("desfasadas", form, { ok: reverifiedMessage(entry.name), fixEntry: entry.id });
}

// ---- queues: "Deshacer" ----------------------------------------------------------------------

/** Deletes the entry a confirmation just created, only if the database proves it is that one, untouched. */
export async function undoDetectedEntry(form: FormData) {
  const supabase = await adminClient();
  const undo = parseUndoForm(form);
  const returnPath = text(form, "return_to");
  const from = queueOf(form) ?? "detectado";
  if (undo?.kind !== "detected-entry") redirect(reviewErrorUrl(from, returnPath, CANNOT_UNDO));
  const [user, row, change, dismissals] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("firmware_compat").select("repo_full_name, updated_at").eq("id", undo.entryId).maybeSingle(),
    supabase
      .from("admin_audit")
      .select("action, user_id, at")
      .eq("table_name", "firmware_compat")
      .eq("row_key", undo.entryId)
      .order("id", { ascending: false })
      .limit(1),
    // Deleting the entry would also delete its dismissed signals: that means something else happened to it.
    supabase.from("firmware_signal_dismissals").select("entry_id").eq("entry_id", undo.entryId).limit(1),
  ]);
  const current = row.data as { repo_full_name: string | null; updated_at: string } | null;
  const allowed =
    !row.error &&
    !change.error &&
    !dismissals.error &&
    !dismissals.data?.length &&
    canUndoEntry(current, change.data?.[0] ?? null, { userId: user.data.user?.id ?? "", repo: undo.repo, now: Date.now() });
  const failed = reviewErrorUrl(from, returnPath, CANNOT_UNDO);
  if (!allowed || !current) redirect(failed);
  const { data, error } = await supabase
    .from("firmware_compat")
    .delete()
    .eq("id", undo.entryId)
    .eq("repo_full_name", current.repo_full_name!)
    .eq("updated_at", current.updated_at)
    .select("id");
  if (error || !data?.length) redirect(failed);
  updateTag(CACHE_TAGS.radar);
  const ok = `Deshecho: se ha borrado la entrada de ${undo.repo}.`;
  const restored = await detectedRow(supabase, undo.repo);
  // Already deleted: if it cannot be read, say so and stay in the queue without asking for an item.
  if (restored.error) redirect(reviewUndoneUrl(from, returnPath, { ok, item: "" }));
  const queue = !restored.row ? from : restored.row.origin === "none" ? "sin-rango" : "detectado";
  redirect(reviewUndoneUrl(queue, returnPath, { ok, item: restored.row?.repo_full_name ?? undo.repo }));
}

async function isMine(supabase: Supabase, row: { dismissed_by: string | null; dismissed_at: string }): Promise<boolean> {
  const { data } = await supabase.auth.getUser();
  return isOwnRecentDecision({ by: row.dismissed_by, at: row.dismissed_at }, { userId: data.user?.id ?? "", now: Date.now() });
}

export async function undoDetectedDismissal(form: FormData) {
  const supabase = await adminClient();
  const undo = parseUndoForm(form);
  const returnPath = text(form, "return_to");
  if (undo?.kind !== "detected-dismissal") redirect(reviewErrorUrl(queueOf(form) ?? "detectado", returnPath, NOT_DISMISSED));
  const queue = queueOf(form) ?? (undo.documentId === null ? "sin-rango" : "detectado");
  const found = supabase.from("firmware_detected_dismissals").select("id, dismissed_by, dismissed_at").eq("repo_full_name", undo.repo);
  const row = await (undo.documentId === null ? found.is("document_id", null) : found.eq("document_id", undo.documentId)).maybeSingle();
  const dismissal = row.data as { id: string; dismissed_by: string | null; dismissed_at: string } | null;
  if (!dismissal) redirect(reviewErrorUrl(queue, returnPath, dbError(row.error) ?? NOT_DISMISSED));
  if (!(await isMine(supabase, dismissal))) redirect(reviewErrorUrl(queue, returnPath, CANNOT_RESTORE));
  const { data, error } = await supabase.from("firmware_detected_dismissals").delete().eq("id", dismissal.id).select("id");
  if (error || !data?.length) redirect(reviewErrorUrl(queue, returnPath, dbError(error) ?? NOT_DISMISSED));
  updateTag(CACHE_TAGS.radar);
  redirect(reviewUndoneUrl(queue, returnPath, { ok: `Descarte deshecho: ${undo.repo}.`, item: undo.repo }));
}

export async function undoSignalDismissal(form: FormData) {
  const supabase = await adminClient();
  const undo = parseUndoForm(form);
  const returnPath = text(form, "return_to");
  if (undo?.kind !== "signal-dismissal") redirect(reviewErrorUrl(queueOf(form) ?? "senales", returnPath, NOT_DISMISSED));
  const row = await supabase
    .from("firmware_signal_dismissals")
    .select("dismissed_by, dismissed_at")
    .eq("entry_id", undo.entryId)
    .eq("source_url", undo.sourceUrl)
    .maybeSingle();
  const dismissal = row.data as { dismissed_by: string | null; dismissed_at: string } | null;
  if (!dismissal) redirect(reviewErrorUrl("senales", returnPath, dbError(row.error) ?? NOT_DISMISSED));
  if (!(await isMine(supabase, dismissal))) redirect(reviewErrorUrl("senales", returnPath, CANNOT_RESTORE));
  const { data, error } = await supabase
    .from("firmware_signal_dismissals")
    .delete()
    .eq("entry_id", undo.entryId)
    .eq("source_url", undo.sourceUrl)
    .eq("dismissed_at", dismissal.dismissed_at)
    .select("entry_id");
  if (error || !data?.length) redirect(reviewErrorUrl("senales", returnPath, dbError(error) ?? NOT_DISMISSED));
  updateTag(CACHE_TAGS.radar);
  redirect(reviewUndoneUrl("senales", returnPath, { ok: "Descarte deshecho: la señal vuelve a la cola.", item: signalKey(undo.entryId, undo.sourceUrl) }));
}

export async function deleteFirmwareEntry(form: FormData) {
  const supabase = await adminClient();
  const { error } = await supabase.from("firmware_compat").delete().eq("id", text(form, "id"));
  await finish(FIRMWARE, error, "Entrada borrada.", [CACHE_TAGS.radar]);
}

export async function reverifyFirmwareEntry(form: FormData) {
  const supabase = await adminClient();
  const id = text(form, "id");
  const entry = await matrixRow(supabase, id);
  if (entry.error) back(FIRMWARE, { error: entry.error });
  if (!entry.row) back(FIRMWARE, { error: ENTRY_GONE });
  // SPEC021 / D1: checked when saving too, the page may be older than the signal.
  const signals = await entrySignals(supabase, id);
  if (signals.error) back(FIRMWARE, { error: signals.error });
  if (signals.rows.length) back(FIRMWARE, { error: reverifyBlocked(signals.rows.length) });
  const { data, error } = await supabase.from("firmware_compat").update({ verified_at: todayMadrid() }).eq("id", id).select("id");
  if (!error && !data?.length) back(FIRMWARE, { error: ENTRY_GONE });
  await finish(FIRMWARE, error, "Entrada reverificada hoy.", [CACHE_TAGS.radar]);
}

export async function dismissFirmwareSignal(form: FormData) {
  const supabase = await adminClient();
  const r = parseDismissal(form);
  if (!r.ok) return failReason(form, signalKey(text(form, "entry_id"), text(form, "source_url")), r.error);
  // Applied or dismissed elsewhere since the screen was drawn.
  const pending = await supabase.from("firmware_signals").select("entry_id").eq("entry_id", r.value.entry_id).eq("source_url", r.value.source_url).limit(1);
  if (pending.error) fail(form, dbError(pending.error)!);
  if (!pending.data?.length) fail(form, GONE);
  const { error } = await supabase.from("firmware_signal_dismissals").insert(r.value);
  if (error) fail(form, error.code === "23505" ? GONE : dbError(error)!);
  done("senales", form, {
    ok: "Señal descartada: ya no aparece en el panel ni en la web.",
    undo: { kind: "signal-dismissal", entryId: r.value.entry_id, sourceUrl: r.value.source_url },
  });
}

export async function restoreFirmwareSignal(form: FormData) {
  const supabase = await adminClient();
  const path = returnTo(form, FIRMWARE);
  const { data, error } = await supabase
    .from("firmware_signal_dismissals")
    .delete()
    .eq("entry_id", text(form, "entry_id"))
    .eq("source_url", text(form, "source_url"))
    .select("entry_id");
  if (!error && !data?.length) back(path, { error: NOT_DISMISSED });
  await finish(path, error, "Descarte deshecho: la señal vuelve a mostrarse si sigue cumpliendo la condición.", [CACHE_TAGS.radar]);
}

/** SPEC020 / RF6: undoes `dismissDetected`. Same key as the dismissal: repo and release (empty `document_id`: no range). */
export async function restoreDetected(form: FormData) {
  const supabase = await adminClient();
  const path = returnTo(form, FIRMWARE);
  const r = parseDetectedRestore(form);
  invalid(path, r);
  const query = supabase.from("firmware_detected_dismissals").delete().eq("repo_full_name", r.value.repo_full_name);
  const { document_id } = r.value;
  const { data, error } = await (document_id === null ? query.is("document_id", null) : query.eq("document_id", document_id)).select("id");
  if (!error && !data?.length) back(path, { error: NOT_DISMISSED });
  await finish(path, error, `Descarte deshecho: ${r.value.repo_full_name} vuelve a proponerse si sigue siendo lo detectado y no está en la matriz.`, [CACHE_TAGS.radar]);
}

// SPEC017: errcodes of admin_dismiss_detected.
const DISMISS_DETECTED_ERRORS: Record<string, string> = {
  "42501": "No tienes permiso para descartar.",
  "22023": "Motivo: es obligatorio al descartar.",
  P0002: GONE,
  "23505": GONE,
};

/** Needs a reason. Used by the "Detectado" and "Sin rango" queues; undone with "Deshacer" or from Descartes. */
export async function dismissDetected(form: FormData) {
  const supabase = await adminClient();
  const r = parseDetectedDismissal(form);
  if (!r.ok) return failReason(form, text(form, "repo_full_name"), r.error);
  const { repo_full_name, document_id, reason } = r.value;
  const { error } = await supabase.rpc("admin_dismiss_detected", { repo_full_name, document_id, reason });
  const message = (error?.code && DISMISS_DETECTED_ERRORS[error.code]) || dbError(error);
  if (message) fail(form, message);
  done(queueOf(form) ?? "detectado", form, {
    ok: `Descartado: ${repo_full_name}. ${dismissalNote(document_id !== null)}`,
    undo: { kind: "detected-dismissal", repo: repo_full_name, documentId: document_id },
  });
}
