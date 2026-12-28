"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/admin/access";
import { getAdminAccess } from "@/lib/admin/auth";
import { CACHE_TAGS } from "@/lib/cache-tags";
import { CATEGORY_ICONS } from "@/lib/category-icons";
import { activeSlugs } from "@/lib/categories";
import { getCategories } from "@/lib/get-categories";
import { dismissalNote, newEntryHref, todayMadrid } from "@/lib/admin/firmware";
import { getAdminSupabase } from "@/lib/admin/supabase";
import {
  parseAlertSettings,
  parseAlertType,
  parseCatalog,
  parseCategory,
  parseCategoryForm,
  parseCategorySlug,
  parseChannelRequest,
  parseDiscoverySettings,
  parseDetectedDismissal,
  parseDismissal,
  parseFirmwareEntry,
  parseFirmwareInfo,
  parseIds,
  parseRepoIds,
  parseReason,
  parseScoreSettings,
  parseSearchSettings,
  parseTextQuery,
  parseTopicGroup,
  text,
  type Result,
} from "@/lib/admin/validation";

/**
 * SPEC006 / RF11 — Server actions of the admin panel. Every action checks the session (and the
 * database checks again through RLS), validates the form, writes with the user's client and
 * comes back to the page with a message in `?ok=` / `?error=`, so forms work without JS.
 */

type Tag = (typeof CACHE_TAGS)[keyof typeof CACHE_TAGS];

function back(path: string, message: { ok: string } | { error: string }): never {
  const [base, query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  params.delete("ok");
  params.delete("error");
  if ("ok" in message) params.set("ok", message.ok);
  else params.set("error", message.error);
  redirect(`${base}?${params.toString()}`);
}

async function adminClient() {
  const access = await getAdminAccess();
  if (access.status === "anonymous") redirect("/admin/login");
  if (access.status !== "admin") redirect("/admin");
  return getAdminSupabase();
}

/** Where to come back: the page that sent the form (only /admin paths). */
const returnTo = (form: FormData, fallback: string) => safeNext(text(form, "return_to") || fallback);

// SPEC011: translation of the database errors of the firmware tables (codes defined in *_firmware_admin.sql).
// SQLSTATE codes raised by the firmware triggers (message starts with "firmware_verified_future" / "firmware_repo_not_tracked").
const FW_VERIFIED_FUTURE_CODE = "FW001";
const FW_REPO_NOT_TRACKED_CODE = "FW002";
// CHECK constraint names (PostgREST puts them in the message of a 23514 error).
const CHECK_MESSAGES: [constraint: string, message: string][] = [
  ["firmware_compat_source_url_legal", "Fuente: apunta a un dominio prohibido (regla legal)."],
  ["firmware_info_source_url_legal", "Fuente: apunta a un dominio prohibido (regla legal)."],
  ["firmware_compat_range_check", "Firmware: el mínimo no puede ser mayor que el máximo."],
  ["search_settings_weights_sum", "Pesos: deben sumar 1."],
  ["search_settings_overlap_lt_max", "Solape (tokens): debe ser menor que el tamaño del fragmento."],
];

function dbError(error: { message: string; code?: string } | null): string | null {
  if (!error) return null;
  if (error.code === FW_VERIFIED_FUTURE_CODE || error.message.includes("firmware_verified_future")) {
    return "Fecha de verificación: no puede ser futura.";
  }
  if (error.code === FW_REPO_NOT_TRACKED_CODE || error.message.includes("firmware_repo_not_tracked")) {
    return "Repositorio: debe ser un repo seguido (añádelo en Candidatos o Repos).";
  }
  if (error.code === "23503") return "Categoría: ya no existe o sigue en uso. Recarga la página.";
  if (error.code === "23505") return "Ya existe un elemento con ese identificador.";
  if (error.code === "23514") {
    const known = CHECK_MESSAGES.find(([constraint]) => error.message.includes(constraint));
    return known ? known[1] : "La base de datos ha rechazado el valor (fuera de rango o con formato no válido).";
  }
  if (error.code === "42501") return "No tienes permiso para hacer este cambio.";
  return `No se ha podido guardar: ${error.message}`;
}

async function finish(path: string, error: { message: string; code?: string } | null, ok: string, tags: Tag[] = []) {
  const message = dbError(error);
  if (message) back(path, { error: message });
  for (const tag of tags) updateTag(tag);
  back(path, { ok });
}

/**
 * SPEC016: slugs a form may submit, read from the database. `all` includes the disabled ones, for forms
 * that keep an existing value (a repo or an alert setting that already uses a disabled category, D6).
 */
async function categorySlugs(path: string, scope: "active" | "all"): Promise<string[]> {
  const r = await getCategories();
  if (!r.ok) back(path, { error: "No se han podido cargar las categorías. Inténtalo de nuevo." });
  return scope === "active" ? activeSlugs(r.categories) : r.categories.map((c) => c.slug);
}

function invalid<T>(path: string, r: Result<T>): asserts r is { ok: true; value: T } {
  if (!r.ok) back(path, { error: r.error });
}

// ---- session (RF1) ---------------------------------------------------------------------------

export async function login(form: FormData) {
  const next = safeNext(text(form, "next"));
  const email = text(form, "email");
  const password = typeof form.get("password") === "string" ? (form.get("password") as string) : "";
  const supabase = await getAdminSupabase();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    // Generic message: never say whether the email or the password is wrong.
    redirect(`/admin/login?error=1&next=${encodeURIComponent(next)}`);
  }
  redirect(next);
}

export async function logout() {
  const supabase = await getAdminSupabase();
  await supabase.auth.signOut();
  redirect("/admin/login");
}

// ---- candidates and repos (RF13, RF14) -------------------------------------------------------

// Following a repo or changing its category also changes the detected radar (SPEC017).
const REPO_TAGS: Tag[] = [CACHE_TAGS.ranking, CACHE_TAGS.radar];

export async function approveCandidate(form: FormData) {
  const supabase = await adminClient();
  const path = returnTo(form, "/admin/candidatos");
  const id = text(form, "id");
  const category = parseCategory(form, await categorySlugs(path, "active"));
  invalid(path, category);
  const { error } = await supabase.rpc("admin_approve_candidate", { candidate_id: id, category: category.value });
  await finish(path, error, "Candidato aprobado: se ingerirá en la próxima sincronización de GitHub.", REPO_TAGS);
}

export async function ignoreCandidates(form: FormData) {
  const supabase = await adminClient();
  const path = returnTo(form, "/admin/candidatos");
  const ids = parseIds(form);
  invalid(path, ids);
  const reason = parseReason(form);
  invalid(path, reason);
  const { data, error } = await supabase.rpc("admin_ignore_candidates", { ids: ids.value, reason: reason.value });
  await finish(path, error, `${data ?? ids.value.length} candidato(s) ignorado(s).`);
}

// SPEC019: errcodes of admin_unapprove_candidate.
const UNAPPROVE_ERRORS: Record<string, string> = {
  "22023": "Motivo: es obligatorio.",
  P0002: "El candidato ya no existe.",
  "55000": "El candidato ya no está aprobado: recarga la página.",
};

export async function unapproveCandidate(form: FormData) {
  const supabase = await adminClient();
  const path = returnTo(form, "/admin/candidatos?estado=approved");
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

// ---- categories (SPEC016 / RF4) --------------------------------------------------------------

const CATEGORIES = "/admin/categorias";
const CATEGORY_TAGS: Tag[] = [CACHE_TAGS.categories, CACHE_TAGS.ranking, CACHE_TAGS.alerts, CACHE_TAGS.radar];
const ICON_KEYS = CATEGORY_ICONS.map((i) => i.key);

export async function createCategory(form: FormData) {
  const supabase = await adminClient();
  const slug = parseCategorySlug(form);
  invalid(CATEGORIES, slug);
  const r = parseCategoryForm(form, ICON_KEYS);
  invalid(CATEGORIES, r);
  const { error } = await supabase.from("repo_categories").insert({ slug: slug.value, ...r.value });
  if (error?.code === "23505") back(CATEGORIES, { error: `Identificador: ya existe una categoría con el slug «${slug.value}».` });
  await finish(CATEGORIES, error, `Categoría «${r.value.label}» creada: ya está en los selectores.`, CATEGORY_TAGS);
}

export async function updateCategory(form: FormData) {
  const supabase = await adminClient();
  const slug = parseCategorySlug(form);
  invalid(CATEGORIES, slug);
  const r = parseCategoryForm(form, ICON_KEYS);
  invalid(CATEGORIES, r);
  const { error } = await supabase.from("repo_categories").update(r.value).eq("slug", slug.value);
  await finish(CATEGORIES, error, `Categoría «${r.value.label}» guardada.`, CATEGORY_TAGS);
}

export async function deleteCategory(form: FormData) {
  const supabase = await adminClient();
  const slug = parseCategorySlug(form);
  invalid(CATEGORIES, slug);
  const { error } = await supabase.from("repo_categories").delete().eq("slug", slug.value);
  if (error?.code === "23503") {
    back(CATEGORIES, { error: `No se puede borrar «${slug.value}»: tiene repos o está en las categorías con alerta. Desactívala para quitarla de los selectores.` });
  }
  await finish(CATEGORIES, error, `Categoría «${slug.value}» borrada.`, CATEGORY_TAGS);
}

// ---- discovery (RF15) ------------------------------------------------------------------------

export async function saveDiscoverySettings(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/descubrimiento";
  const r = parseDiscoverySettings(form);
  invalid(path, r);
  const { error } = await supabase.from("github_discovery_settings").update(r.value).eq("id", 1);
  await finish(path, error, "Ajustes de descubrimiento guardados.");
}

export async function saveTopicGroup(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/descubrimiento";
  const r = parseTopicGroup(form);
  invalid(path, r);
  const original = text(form, "original_name");
  const { error } = original
    ? await supabase.from("github_topic_groups").update(r.value).eq("name", original)
    : await supabase.from("github_topic_groups").insert(r.value);
  await finish(path, error, original ? "Grupo actualizado." : "Grupo creado.");
}

export async function deleteTopicGroup(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/descubrimiento";
  const { error } = await supabase.from("github_topic_groups").delete().eq("name", text(form, "name"));
  await finish(path, error, "Grupo borrado.");
}

export async function saveTextQuery(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/descubrimiento";
  const r = parseTextQuery(form);
  invalid(path, r);
  const id = text(form, "id");
  const { error } = id
    ? await supabase.from("github_text_queries").update(r.value).eq("id", id)
    : await supabase.from("github_text_queries").insert(r.value);
  await finish(path, error, id ? "Búsqueda actualizada." : "Búsqueda añadida.");
}

export async function deleteTextQuery(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/descubrimiento";
  const { error } = await supabase.from("github_text_queries").delete().eq("id", text(form, "id"));
  await finish(path, error, "Búsqueda borrada.");
}

// ---- alerts (RF16) ---------------------------------------------------------------------------

export async function saveAlertSettings(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/alertas";
  const r = parseAlertSettings(form, await categorySlugs(path, "all"));
  invalid(path, r);
  const { error } = await supabase.from("alert_settings").update(r.value).eq("id", 1);
  await finish(path, error, "Ajustes de alertas guardados.", [CACHE_TAGS.alerts]);
}

export async function saveAlertType(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/alertas";
  const r = parseAlertType(form);
  invalid(path, r);
  const { error } = await supabase.from("alert_types").update(r.value).eq("type", text(form, "type"));
  await finish(path, error, "Tipo de alerta guardado.", [CACHE_TAGS.alerts]);
}

export async function requestChannel(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/alertas";
  const r = parseChannelRequest(form);
  invalid(path, r);
  const { error } = await supabase.from("youtube_channel_requests").insert(r.value);
  await finish(path, error, `Canal ${r.value.handle} pendiente: se resolverá en la próxima ejecución de youtube-sync.`);
}

export async function cancelChannelRequest(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/alertas";
  const { error } = await supabase.from("youtube_channel_requests").delete().eq("handle", text(form, "handle"));
  await finish(path, error, "Petición de canal cancelada.");
}

export async function toggleChannel(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/alertas";
  const { error } = await supabase
    .from("youtube_channels")
    .update({ enabled: form.get("enabled") === "true" })
    .eq("channel_id", text(form, "channel_id"));
  await finish(path, error, "Canal actualizado.");
}

export async function removeChannel(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/alertas";
  const { error } = await supabase.from("youtube_channels").delete().eq("channel_id", text(form, "channel_id"));
  await finish(path, error, "Canal quitado junto con sus vídeos y alertas.", [CACHE_TAGS.alerts]);
}

export async function saveCatalog(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/alertas";
  const r = parseCatalog(form);
  invalid(path, r);
  const original = text(form, "original_id");
  const { id, ...rest } = r.value;
  const { error } = original
    ? await supabase.from("catalog_sources").update(rest).eq("id", original)
    : await supabase.from("catalog_sources").insert({ id, ...rest });
  await finish(path, error, original ? "Catálogo actualizado." : "Catálogo añadido: se leerá en la próxima ejecución.", [CACHE_TAGS.alerts]);
}

export async function removeCatalog(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/alertas";
  const { error } = await supabase.from("catalog_sources").delete().eq("id", text(form, "id"));
  await finish(path, error, "Catálogo quitado junto con sus apps y alertas.", [CACHE_TAGS.alerts]);
}

export async function setAlertHidden(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/alertas";
  const hidden = form.get("hidden") === "true";
  const { error } = await supabase.from("alerts").update({ hidden }).eq("dedupe_key", text(form, "dedupe_key"));
  await finish(path, error, hidden ? "Alerta oculta." : "Alerta visible de nuevo.", [CACHE_TAGS.alerts]);
}

// ---- ranking (RF17) --------------------------------------------------------------------------

export async function saveScoreSettings(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ranking";
  const r = parseScoreSettings(form);
  invalid(path, r);
  const { error } = await supabase.from("score_settings").update(r.value).eq("id", 1);
  await finish(path, error, "Pesos del ranking guardados: la portada ya usa los nuevos.", [CACHE_TAGS.ranking]);
}

// ---- search (SPEC007 / RF5) ------------------------------------------------------------------

export async function saveSearchSettings(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/busqueda";
  const r = parseSearchSettings(form);
  invalid(path, r);
  const { error } = await supabase.from("search_settings").update(r.value).eq("id", 1);
  await finish(path, error, "Ajustes de búsqueda guardados.", [CACHE_TAGS.search]);
}

// ---- firmware matrix (SPEC011 / RF8) ---------------------------------------------------------

const FIRMWARE = "/admin/firmware";

export async function saveFirmwareEntry(form: FormData) {
  const supabase = await adminClient();
  const r = parseFirmwareEntry(form, todayMadrid());
  const original = text(form, "original_id");
  // A failed new entry comes back with everything typed.
  const path = original ? `${FIRMWARE}?editar=${encodeURIComponent(original)}` : newEntryHref((name) => text(form, name));
  invalid(path, r);
  const { id, ...rest } = r.value;
  const { error } = original
    ? await supabase.from("firmware_compat").update(rest).eq("id", original)
    : await supabase.from("firmware_compat").insert({ id, ...rest });
  // On a database error come back to the form (editing) so nothing typed is lost; on success go to the list.
  const message = dbError(error);
  if (message) back(path, { error: message });
  await finish(FIRMWARE, null, original ? "Entrada actualizada." : "Entrada creada.", [CACHE_TAGS.radar]);
}

export async function deleteFirmwareEntry(form: FormData) {
  const supabase = await adminClient();
  const { error } = await supabase.from("firmware_compat").delete().eq("id", text(form, "id"));
  await finish(FIRMWARE, error, "Entrada borrada.", [CACHE_TAGS.radar]);
}

export async function reverifyFirmwareEntry(form: FormData) {
  const supabase = await adminClient();
  const { error } = await supabase.from("firmware_compat").update({ verified_at: todayMadrid() }).eq("id", text(form, "id"));
  await finish(FIRMWARE, error, "Entrada reverificada hoy.", [CACHE_TAGS.radar]);
}

export async function saveFirmwareInfo(form: FormData) {
  const supabase = await adminClient();
  const r = parseFirmwareInfo(form, todayMadrid());
  invalid(FIRMWARE, r);
  const { error } = await supabase.from("firmware_info").update(r.value).eq("id", 1);
  await finish(FIRMWARE, error, "Último firmware guardado.", [CACHE_TAGS.radar]);
}

export async function dismissFirmwareSignal(form: FormData) {
  const supabase = await adminClient();
  const r = parseDismissal(form);
  invalid(FIRMWARE, r);
  const { error } = await supabase.from("firmware_signal_dismissals").insert(r.value);
  await finish(FIRMWARE, error, "Señal descartada: ya no aparece en el panel ni en la web.", [CACHE_TAGS.radar]);
}

export async function restoreFirmwareSignal(form: FormData) {
  const supabase = await adminClient();
  const { error } = await supabase
    .from("firmware_signal_dismissals")
    .delete()
    .eq("entry_id", text(form, "entry_id"))
    .eq("source_url", text(form, "source_url"));
  await finish(FIRMWARE, error, "Descarte deshecho: la señal vuelve a mostrarse si sigue cumpliendo la condición.", [CACHE_TAGS.radar]);
}

// SPEC017: errcodes of admin_dismiss_detected.
const DISMISS_DETECTED_ERRORS: Record<string, string> = {
  "42501": "No tienes permiso para descartar.",
  "22023": "Motivo: es obligatorio al descartar.",
  P0002: "Ya no está pendiente: se ha confirmado, descartado o ha cambiado. Recarga la página.",
};

/** Needs a reason. The button asks for confirmation because the panel cannot undo it (only another release, or a first range, proposes it again). */
export async function dismissDetected(form: FormData) {
  const supabase = await adminClient();
  const r = parseDetectedDismissal(form);
  invalid(FIRMWARE, r);
  const { error } = await supabase.rpc("admin_dismiss_detected", {
    repo_full_name: r.value.repo_full_name,
    document_id: r.value.document_id,
    reason: r.value.reason,
  });
  const known = error?.code ? DISMISS_DETECTED_ERRORS[error.code] : undefined;
  if (known) back(FIRMWARE, { error: known });
  await finish(FIRMWARE, error, `Descartado: ${r.value.repo_full_name}. ${dismissalNote(r.value.document_id !== null)}`, [CACHE_TAGS.radar]);
}
