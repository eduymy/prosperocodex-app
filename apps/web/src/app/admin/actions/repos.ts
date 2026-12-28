"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { bulkIgnoreResult, decisionBlocker, parseIgnoreChoice } from "@/lib/admin/candidate-review";
import { clearQueueDraft, keepQueueDraft } from "@/lib/admin/queue-draft";
import { isOwnRecentDecision, parseUndoForm, queueErrorField, reviewDoneUrl, reviewErrorUrl, reviewUndoneUrl } from "@/lib/admin/review";
import { CACHE_TAGS } from "@/lib/cache-tags";
import { parseCategory, parseIds, parseRepoIds, parseReason, text } from "@/lib/admin/validation";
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
  const { error } = await supabase.rpc("admin_approve_candidate", { candidate_id: id, category: category.value });
  await finish(path, error, "Candidato aprobado: se ingerirá en la próxima sincronización de GitHub.", REPO_TAGS);
}

export async function ignoreCandidates(form: FormData) {
  const supabase = await adminClient();
  const path = returnTo(form, "/admin/repos?estado=pending");
  const ids = parseIds(form);
  invalid(path, ids);
  const reason = parseReason(form);
  invalid(path, reason);
  const { data, error } = await supabase.rpc("admin_ignore_candidates", { ids: ids.value, reason: reason.value });
  const message = dbError(error);
  if (message) back(path, { error: message });
  // SPEC021 / RF1: the function returns how many it changed.
  back(path, bulkIgnoreResult(typeof data === "number" ? data : ids.value.length, ids.value.length));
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
  // Reversible (the repo can be followed again), so no confirmation is required (SPEC012 / D4).
  const { error } = await supabase.from("github_repos").update({ tracked: false }).eq("id", text(form, "id"));
  await finish(path, error, "Repo retirado: sus documentos se quitan en la próxima sincronización.", REPO_TAGS);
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
  "55000": "El candidato ya está pendiente: no hay nada que deshacer.",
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
  if (candidate.state === "pending") redirect(reviewErrorUrl("candidatos", from, REOPEN_ERRORS["55000"]));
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
