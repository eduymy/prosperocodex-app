"use server";

import { randomUUID } from "node:crypto";
import { updateTag } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { decisionBlocker, parseIgnoreChoice } from "@/lib/admin/candidate-review";
import { encodeReport, REPORT_COOKIE } from "@/lib/admin/batch-report";
import { approveItems, batchAction, keptForm, parseSelection, readRows, type BatchReport, type BatchRow } from "@/lib/admin/candidate-batch";
import { untrackMessage } from "@/lib/admin/tracked-repos";
import { clearQueueDraft, keepQueueDraft } from "@/lib/admin/queue-draft";
import { isOwnRecentDecision, parseUndoForm, queueErrorField, reviewDoneUrl, reviewErrorUrl, reviewUndoneUrl } from "@/lib/admin/review";
import { CACHE_TAGS } from "@/lib/cache-tags";
import { parseCategory, parseIds, parseRepoIds, parseReason, parseUuid, text } from "@/lib/admin/validation";
import { adminClient, back, categorySlugs, dbError, finish, invalid, returnTo, type Tag } from "./shared";

/**
 * SPEC006 / RF11 — Server actions of the admin panel (candidates and repos). Every action checks the session (and the
 * database checks again through RLS), validates the form, writes with the user's client and
 * comes back to the page with a message in `?ok=` / `?error=`, so forms work without JS.
 */

// ---- candidates and repos (RF13, RF14) -------------------------------------------------------

// Following a repo or changing its category also changes the detected radar (SPEC017).
const REPO_TAGS: Tag[] = [CACHE_TAGS.ranking, CACHE_TAGS.radar];

export async function approveCandidate(form: FormData) {
  const supabase = await adminClient();
  const path = returnTo(form, "/admin/repos?estado=pending");
  const id = text(form, "id");
  const category = parseCategory(form, await categorySlugs(path, "active"));
  invalid(path, category);
  const expected = text(form, "expected_state");
  if (expected) {
    const { data, error } = await supabase.from("github_candidates").select("state").eq("id", id).maybeSingle();
    const message = dbError(error);
    if (message) back(path, { error: message });
    if ((data as { state: string } | null)?.state !== expected) back(path, { error: "No se ha cambiado nada: el candidato ya estaba resuelto." });
  }
  const { error } = await supabase.rpc("admin_approve_candidate", { candidate_id: id, category: category.value });
  await finish(path, error, "Candidato aprobado: se ingerirá en la próxima sincronización de GitHub.", REPO_TAGS);
}

// SPEC019: errcodes of admin_unapprove_candidate.
const UNAPPROVE_ERRORS: Record<string, string> = {
  "22023": "Motivo: es obligatorio.",
  P0002: "El candidato ya no existe.",
  "55000": "El candidato ya no está aprobado: recarga la página.",
};

export async function unapproveCandidate(form: FormData) {
  const supabase = await adminClient();
  const path = returnTo(form, "/admin/repos?estado=approved");
  const reason = parseReason(form);
  invalid(path, reason);
  // Reversible (the candidate can be approved again from "Ignorados"), so no confirmation (SPEC019 / D4).
  const { error } = await supabase.rpc("admin_unapprove_candidate", { candidate_id: text(form, "id"), reason: reason.value });
  const known = error?.code ? UNAPPROVE_ERRORS[error.code] : undefined;
  if (known) back(path, { error: known });
  await finish(path, error, "Candidato ignorado y repo retirado: sus documentos se quitan en la próxima sincronización.", REPO_TAGS);
}

export async function updateRepoCategory(form: FormData) {
  const supabase = await adminClient();
  const path = returnTo(form, "/admin/repos");
  const category = parseCategory(form, await categorySlugs(path, "all"));
  invalid(path, category);
  const { error } = await supabase.from("github_repos").update({ category: category.value }).eq("id", text(form, "id"));
  await finish(path, error, "Categoría actualizada.", REPO_TAGS);
}

export async function untrackRepo(form: FormData) {
  const supabase = await adminClient();
  const path = returnTo(form, "/admin/repos");
  // Reversible from the database, so no confirmation is required (SPEC012 / D4); the catalog ones ask
  // for it in the page (SPEC030 / D10), because they never come back on their own.
  const { data, error } = await supabase.from("github_repos").update({ tracked: false }).eq("id", text(form, "id")).select("origin").maybeSingle();
  await finish(path, error, untrackMessage((data as { origin: string } | null)?.origin ?? null), REPO_TAGS);
}

/** SPEC016 / RF5, D9: re-classify in bulk the repos ticked in the suggestion preview. */
export async function applyCategorySuggestions(form: FormData) {
  const supabase = await adminClient();
  const path = returnTo(form, "/admin/repos");
  const ids = parseRepoIds(form);
  invalid(path, ids);
  const { data, error } = await supabase.rpc("admin_apply_category_suggestions", { repo_ids: ids.value });
  const message = dbError(error);
  if (message) back(path, { error: message });
  const n = typeof data === "number" ? data : 0;
  if (n === 0) back(path, { ok: "No había cambios pendientes: esos repos ya tienen la categoría sugerida o han dejado de seguirse." });
  await finish(path, null, n === 1 ? "1 repo reclasificado." : `${n} repos reclasificados.`, [...REPO_TAGS, CACHE_TAGS.alerts]);
}

// ---- batches and held candidates (SPEC030 / RF2, RF3) ----------------------------------------

/** Comes back to the list with the report of the batch in a cookie (`?lote=`). */
async function reportBack(path: string, report: Omit<BatchReport, "nonce">): Promise<never> {
  const nonce = randomUUID().slice(0, 8);
  (await cookies()).set(REPORT_COOKIE, encodeReport({ nonce, ...report }), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/admin/repos",
    maxAge: 600,
  });
  const [base, query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  params.delete("ok");
  params.delete("error");
  params.set("lote", nonce);
  redirect(`${base}?${params}#lote`);
}

/** The two buttons of the bulk bar (`op`): approve or ignore the ticked candidates. */
export async function decideCandidates(form: FormData) {
  const supabase = await adminClient();
  const path = returnTo(form, "/admin/repos?estado=pending");
  const action = batchAction(text(form, "op"));
  if (!action) back(path, { error: "Acción no válida." });
  const selection = parseSelection(form);
  const keep = keptForm(form, selection.ok ? selection.value : []);
  const rejected = (error: string) => reportBack(path, { action, done: 0, batchId: null, failed: [], error, keep });
  if (!selection.ok) return rejected(`${selection.error}.`);

  if (action === "ignore") {
    const reason = parseIgnoreChoice(form);
    if (!reason.ok) return rejected(reason.error);
    const { data, error } = await supabase.rpc("admin_ignore_batch", { ids: selection.value, reason: reason.value });
    const message = dbError(error);
    if (message) return rejected(message);
    const result = readRows("ignore", (data ?? []) as BatchRow[]);
    return reportBack(path, { action, ...result, ...(result.failed.length > 0 && { keep }) });
  }

  const slugs = await categorySlugs(path, "active");
  const { items, missing } = approveItems(form, selection.value, slugs);
  // The ones without a category are not sent: they are named in the report.
  let skipped: BatchRow[] = [];
  if (missing.length > 0) {
    const { data, error } = await supabase.from("github_candidates").select("id, full_name").in("id", missing);
    const message = dbError(error);
    if (message) return rejected(message);
    const names = new Map(((data ?? []) as { id: string; full_name: string }[]).map((c) => [c.id, c.full_name]));
    skipped = missing.map((id) => ({ candidate_id: id, full_name: names.get(id) ?? null, result: "no_category" }));
  }
  let rows: BatchRow[] = [];
  if (items.length > 0) {
    const { data, error } = await supabase.rpc("admin_approve_batch", { items });
    const message = dbError(error);
    if (message) return rejected(message);
    rows = (data ?? []) as BatchRow[];
  }
  const result = readRows("approve", [...rows, ...skipped]);
  if (result.done > 0) for (const tag of REPO_TAGS) updateTag(tag);
  return reportBack(path, { action, ...result, ...(result.failed.length > 0 && { keep }) });
}

// Errcodes of admin_undo_batch.
const UNDO_BATCH_ERRORS: Record<string, string> = {
  P0002: "El lote ya no existe.",
  "55000": "El lote ya estaba deshecho.",
};

export async function undoCandidateBatch(form: FormData) {
  const supabase = await adminClient();
  const path = returnTo(form, "/admin/repos?estado=pending");
  const batch = parseUuid(form, "batch");
  if (!batch.ok) back(path, { error: batch.error });
  const { data, error } = await supabase.rpc("admin_undo_batch", { batch: batch.value });
  const message = (error?.code ? UNDO_BATCH_ERRORS[error.code] : undefined) ?? dbError(error);
  if (message) {
    // Any other failure can be retried: the report keeps the batch, or its button would be lost.
    const retry = !(error?.code && error.code in UNDO_BATCH_ERRORS);
    return reportBack(path, { action: "undo", done: 0, batchId: retry ? batch.value : null, failed: [], error: message });
  }
  const result = readRows("undo", (data ?? []) as BatchRow[]);
  // Undoing an approval stops tracking its repos.
  for (const tag of REPO_TAGS) updateTag(tag);
  return reportBack(path, { action: "undo", ...result, batchId: null });
}

/** A sensitive candidate, pending or held, is decided on its own: `admin_ignore_batch` refuses them. */
export async function ignoreSensitiveCandidate(form: FormData) {
  const supabase = await adminClient();
  const path = returnTo(form, "/admin/repos?estado=held");
  const ids = parseIds(form);
  invalid(path, ids);
  const reason = parseIgnoreChoice(form);
  if (!reason.ok) back(path, { error: reason.error });
  const { data, error } = await supabase.rpc("admin_ignore_candidates", { ids: [ids.value[0]], reason: reason.value });
  // The function returns how many it changed.
  if (!error && data === 0) back(path, { error: "El candidato ya estaba resuelto: recarga la página." });
  await finish(path, error, "Candidato ignorado.");
}

// ---- review queue of candidates (SPEC020 / RF3, RF4) -----------------------------------------

/**
 * Reads the candidate of a decision of the queue and stops if it is no longer pending. It is a check
 * before writing, not a lock: approving accepts any state.
 */
async function pendingCandidate(supabase: Awaited<ReturnType<typeof adminClient>>, form: FormData, back_to: string) {
  const ids = parseIds(form);
  if (!ids.ok) redirect(reviewErrorUrl("candidatos", back_to, "El candidato no es válido."));
  const id = ids.value[0];
  const { data, error } = await supabase.from("github_candidates").select("full_name, state").eq("id", id).maybeSingle();
  const candidate = data as { full_name: string; state: string } | null;
  const message = dbError(error) ?? decisionBlocker(candidate);
  if (message || !candidate) redirect(reviewErrorUrl("candidatos", back_to, message ?? "El candidato ya no existe."));
  return { id, name: candidate.full_name };
}

export async function approveReviewCandidate(form: FormData) {
  const supabase = await adminClient();
  const from = text(form, "return_to");
  const { id, name } = await pendingCandidate(supabase, form, from);
  const slugs = await categorySlugs("/admin/revisar/candidatos", "active");
  const category = parseCategory(form, slugs);
  if (!category.ok) redirect(reviewErrorUrl("candidatos", from, category.error));
  const { error } = await supabase.rpc("admin_approve_candidate", { candidate_id: id, category: category.value });
  const message = dbError(error);
  if (message) redirect(reviewErrorUrl("candidatos", from, message));
  for (const tag of REPO_TAGS) updateTag(tag);
  redirect(reviewDoneUrl("candidatos", from, { ok: `${name} aprobado: se ingerirá en la próxima sincronización de GitHub.`, undo: { kind: "candidate", id } }));
}

export async function ignoreReviewCandidate(form: FormData) {
  const supabase = await adminClient();
  const from = text(form, "return_to");
  const { id, name } = await pendingCandidate(supabase, form, from);
  const reason = parseIgnoreChoice(form);
  if (!reason.ok) {
    // The queue renders "Otro" ticked again, with what was typed.
    const typed = { reason_choice: [text(form, "reason_choice")], reason_other: [text(form, "reason_other")] };
    await keepQueueDraft(id, typed, reason.error, queueErrorField(reason.error));
    redirect(reviewErrorUrl("candidatos", from, reason.error));
  }
  const { data, error } = await supabase.rpc("admin_ignore_candidates", { ids: [id], reason: reason.value });
  const message = dbError(error);
  if (message) redirect(reviewErrorUrl("candidatos", from, message));
  await clearQueueDraft();
  // Resolved by someone else between the check and the write (SPEC021 / RF1).
  if (data === 0) redirect(reviewErrorUrl("candidatos", from, "No se ha cambiado nada: el candidato ya estaba resuelto."));
  redirect(reviewDoneUrl("candidatos", from, { ok: `${name} ignorado. Motivo: ${reason.value}.`.replace(/\.\.$/, "."), undo: { kind: "candidate", id } }));
}

// Errcodes of admin_reopen_candidate.
const REOPEN_ERRORS: Record<string, string> = {
  P0002: "El candidato ya no existe.",
  "55000": "El candidato ya está sin decidir: no hay nada que deshacer.",
};

export async function reopenReviewCandidate(form: FormData) {
  const supabase = await adminClient();
  const from = text(form, "return_to");
  const undo = parseUndoForm(form);
  if (undo?.kind !== "candidate") redirect(reviewErrorUrl("candidatos", from, "No se puede deshacer: faltan datos."));
  const [row, user] = await Promise.all([
    supabase.from("github_candidates").select("state, reviewed_by, reviewed_at").eq("id", undo.id).maybeSingle(),
    supabase.auth.getUser(),
  ]);
  const candidate = row.data as { state: string; reviewed_by: string | null; reviewed_at: string | null } | null;
  if (!candidate) redirect(reviewErrorUrl("candidatos", from, dbError(row.error) ?? REOPEN_ERRORS.P0002));
  if (candidate.state === "pending" || candidate.state === "held") redirect(reviewErrorUrl("candidatos", from, REOPEN_ERRORS["55000"]));
  const decision = { by: candidate.reviewed_by, at: candidate.reviewed_at };
  if (!isOwnRecentDecision(decision, { userId: user.data.user?.id ?? "", now: Date.now() })) {
    redirect(reviewErrorUrl("candidatos", from, "Desde aquí solo se deshace lo que has decidido tú en la última hora. Cámbialo en Repos."));
  }
  const { error } = await supabase.rpc("admin_reopen_candidate", { candidate_id: undo.id });
  const message = (error?.code ? REOPEN_ERRORS[error.code] : undefined) ?? dbError(error);
  if (message) redirect(reviewErrorUrl("candidatos", from, message));
  // Reopening an approved candidate stops tracking its repo.
  for (const tag of REPO_TAGS) updateTag(tag);
  redirect(reviewUndoneUrl("candidatos", from, { ok: "Deshecho: el candidato vuelve a estar pendiente.", item: undo.id }));
}
