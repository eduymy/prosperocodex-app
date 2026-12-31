"use server";

import { updateTag } from "next/cache";
import type { EditorResult } from "@/components/admin/firmware/entry-dialog-form";
import { CACHE_TAGS } from "@/lib/cache-tags";
import { CATEGORY_ICONS } from "@/lib/category-icons";
import { SUMMARY_MAX } from "@/lib/admin/alert-summaries";
import { alertTypeId, typeWithName } from "@/lib/admin/alert-types";
import { todayMadrid } from "@/lib/admin/firmware";
import {
  parseAlertSettings,
  parseAlertSummary,
  parseAlertType,
  parseCatalog,
  parseCategoryForm,
  parseCategorySlug,
  parseChannelRequest,
  parseDiscoverySettings,
  parseFirmwareInfo,
  parseNewAlertType,
  parseScoreSettings,
  parseSearchSettings,
  parseTextQuery,
  parseTopicGroup,
  text,
  type Result,
} from "@/lib/admin/validation";
import { formKey } from "@/lib/admin/form-draft";
import { rejectForm } from "./draft";
import { adminClient, back, categorySlugs, dbError, finish, invalid, type Tag } from "./shared";

/**
 * SPEC006 / RF11 — Server actions of the admin panel (settings). Every action checks the session (and the
 * database checks again through RLS), validates the form, writes with the user's client and
 * comes back to the page with a message in `?ok=` / `?error=`, so forms work without JS.
 *
 * SPEC020 / T8: a rejected form also comes back with what was typed and the field that failed
 * (`rejectForm`).
 */

/** Database errors that belong to one field: keyed by SQLSTATE or by CHECK constraint name. */
type DbFields = Record<string, [field: string, message?: string]>;

/** `finish` for a form with fields: a database error also keeps what was typed. */
async function finishForm(
  path: string,
  key: string,
  form: FormData,
  error: { message: string; code?: string } | null,
  ok: string,
  tags: Tag[] = [],
  fields: DbFields = {},
) {
  if (error) {
    const known = Object.entries(fields).find(([code]) => error.code === code || error.message.includes(code));
    const [field, message] = known?.[1] ?? [];
    return rejectForm(path, key, form, message ?? dbError(error)!, field);
  }
  return finish(path, null, ok, tags);
}

/** A form that did not pass validation. */
const reject = (path: string, key: string, form: FormData, r: Extract<Result<unknown>, { ok: false }>) =>
  rejectForm(path, key, form, r.error, r.field);

// ---- categories (SPEC016 / RF4) --------------------------------------------------------------

const CATEGORIES = "/admin/ajustes/categorias";
const CATEGORY_TAGS: Tag[] = [CACHE_TAGS.categories, CACHE_TAGS.ranking, CACHE_TAGS.alerts, CACHE_TAGS.radar];
const ICON_KEYS = CATEGORY_ICONS.map((i) => i.key);

export async function createCategory(form: FormData) {
  const supabase = await adminClient();
  const key = formKey("category");
  const slug = parseCategorySlug(form);
  if (!slug.ok) return reject(CATEGORIES, key, form, slug);
  const r = parseCategoryForm(form, ICON_KEYS);
  if (!r.ok) return reject(CATEGORIES, key, form, r);
  const { error } = await supabase.from("repo_categories").insert({ slug: slug.value, ...r.value });
  await finishForm(CATEGORIES, key, form, error, `Categoría «${r.value.label}» creada: ya está en los selectores.`, CATEGORY_TAGS, {
    "23505": ["slug", `Identificador: ya existe una categoría con el slug «${slug.value}».`],
  });
}

export async function updateCategory(form: FormData) {
  const supabase = await adminClient();
  const slug = parseCategorySlug(form);
  invalid(CATEGORIES, slug);
  const key = formKey("category", slug.value);
  const r = parseCategoryForm(form, ICON_KEYS);
  if (!r.ok) return reject(CATEGORIES, key, form, r);
  const { error } = await supabase.from("repo_categories").update(r.value).eq("slug", slug.value);
  await finishForm(CATEGORIES, key, form, error, `Categoría «${r.value.label}» guardada.`, CATEGORY_TAGS);
}

export async function deleteCategory(form: FormData) {
  const supabase = await adminClient();
  const slug = parseCategorySlug(form);
  invalid(CATEGORIES, slug);
  const { error } = await supabase.from("repo_categories").delete().eq("slug", slug.value);
  if (error?.code === "23503" && error.message.includes("firmware_compat_kind_fkey")) {
    back(CATEGORIES, {
      error: `No se puede borrar «${slug.value}»: la matriz de firmware tiene entradas de esta categoría. En Firmware, cambia su tipo o bórralas; o desactiva la categoría.`,
    });
  }
  if (error?.code === "23503") {
    back(CATEGORIES, { error: `No se puede borrar «${slug.value}»: tiene repos o está en las categorías con alerta. Desactívala para quitarla de los selectores.` });
  }
  await finish(CATEGORIES, error, `Categoría «${slug.value}» borrada.`, CATEGORY_TAGS);
}

// ---- discovery (RF15) ------------------------------------------------------------------------

export async function saveDiscoverySettings(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ajustes/descubrimiento";
  const key = formKey("discovery");
  const r = parseDiscoverySettings(form);
  if (!r.ok) return reject(path, key, form, r);
  const { error } = await supabase.from("github_discovery_settings").update(r.value).eq("id", 1);
  await finishForm(path, key, form, error, "Ajustes de descubrimiento guardados. La cola de candidatos se recalcula al momento si cambian las estrellas o las frases de cebo.");
}

export async function saveTopicGroup(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ajustes/descubrimiento";
  const original = text(form, "original_name");
  const key = formKey("group", original);
  const r = parseTopicGroup(form);
  if (!r.ok) return reject(path, key, form, r);
  const { error } = original
    ? await supabase.from("github_topic_groups").update(r.value).eq("name", original)
    : await supabase.from("github_topic_groups").insert(r.value);
  await finishForm(path, key, form, error, original ? "Grupo actualizado." : "Grupo creado.", [], {
    "23505": ["name", "Nombre: ya existe un grupo con ese nombre."],
  });
}

export async function deleteTopicGroup(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ajustes/descubrimiento";
  const { error } = await supabase.from("github_topic_groups").delete().eq("name", text(form, "name"));
  await finish(path, error, "Grupo borrado.");
}

export async function saveTextQuery(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ajustes/descubrimiento";
  const id = text(form, "id");
  const key = formKey("query", id);
  const r = parseTextQuery(form);
  if (!r.ok) return reject(path, key, form, r);
  const { error } = id
    ? await supabase.from("github_text_queries").update(r.value).eq("id", id)
    : await supabase.from("github_text_queries").insert(r.value);
  await finishForm(path, key, form, error, id ? "Búsqueda actualizada." : "Búsqueda añadida.", [], {
    "23505": ["query", "Búsqueda: ya existe."],
  });
}

export async function deleteTextQuery(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ajustes/descubrimiento";
  const { error } = await supabase.from("github_text_queries").delete().eq("id", text(form, "id"));
  await finish(path, error, "Búsqueda borrada.");
}

// ---- alerts (RF16) ---------------------------------------------------------------------------

export async function saveAlertSettings(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ajustes/alertas";
  const key = formKey("alerts");
  const r = parseAlertSettings(form, await categorySlugs(path, "all"));
  if (!r.ok) return reject(path, key, form, r);
  const { error } = await supabase.from("alert_settings").update(r.value).eq("id", 1);
  await finishForm(path, key, form, error, "Ajustes de alertas guardados.", [CACHE_TAGS.alerts]);
}

// ---- alert types (SPEC033 / RF3) -------------------------------------------------------------

const ALERTS = "/admin/ajustes/alertas";
const TYPE_GONE = "Ese tipo ya no existe: se habrá borrado antes. Recarga la página.";

type TypeWrite = { id: string; name: string; ok: string } | { error: string; field?: string };

/** Creates (no `type` field) or edits a type. Checks the access first, as every action. */
async function writeAlertType(form: FormData): Promise<TypeWrite> {
  const supabase = await adminClient();
  const original = text(form, "type");
  const r = original ? parseAlertType(form) : parseNewAlertType(form);
  if (!r.ok) return r;
  const name = r.value.label;
  const type = original || alertTypeId(name);
  // Two types with the same name could not be told apart in the filters.
  const existing = await supabase.from("alert_types").select("type, label");
  if (existing.error) return { error: dbError(existing.error)! };
  if (typeWithName(existing.data, name, original)) return { error: "Nombre: ya hay un tipo con ese nombre. Elige otro.", field: "label" };
  const table = supabase.from("alert_types");
  const written = await (original ? table.update(r.value).eq("type", original) : table.insert(r.value)).select("type");
  if (written.error?.code === "23505") {
    return { error: `Nombre: ya existe un tipo con el identificador «${type}». Elige otro nombre.`, field: "label" };
  }
  if (written.error) return { error: dbError(written.error)! };
  if (!written.data?.length) return { error: TYPE_GONE };
  updateTag(CACHE_TAGS.alerts);
  return { id: type, name, ok: `Tipo «${name}» ${original ? "guardado" : "creado"}. Se aplica a las alertas vigentes en la siguiente ingesta.` };
}

/** The plain form, without JS. */
export async function saveAlertType(form: FormData) {
  const r = await writeAlertType(form);
  if ("error" in r) {
    const original = text(form, "type");
    return rejectForm(ALERTS, formKey("alert-type", original), form, r.error, r.field);
  }
  back(`${ALERTS}#tipos`, { ok: r.ok });
}

/** The same save from its window (SPEC031): the answer draws the page again, without navigating. */
export async function saveAlertTypeInWindow(form: FormData): Promise<EditorResult> {
  const r = await writeAlertType(form);
  if (!("error" in r)) return { form: null, error: null, saved: { id: r.id, name: r.ok } };
  // No refresh for a type that has gone: its row holds this window, and the error would go with it.
  return { form: null, error: r.error };
}

export async function deleteAlertType(form: FormData) {
  const supabase = await adminClient();
  const { data, error } = await supabase.from("alert_types").delete().eq("type", text(form, "type")).select("label");
  if (!error && !data?.length) back(`${ALERTS}#tipos`, { error: TYPE_GONE });
  await finish(`${ALERTS}#tipos`, error, `Tipo «${data?.[0]?.label}» borrado.`, [CACHE_TAGS.alerts]);
}

// ---- sentences of the alerts (SPEC035 / RF6) -------------------------------------------------

/**
 * From the window of an alert (SPEC031): saves the sentence written by hand or, with `op=auto`, goes back to
 * the automatic one. It is the sentence of the subject: every alert that shares it changes.
 */
export async function saveAlertSummaryInWindow(form: FormData): Promise<EditorResult> {
  const supabase = await adminClient();
  const rejected = (error: string): EditorResult => ({ form: null, error });
  const r = parseAlertSummary(form);
  if (!r.ok) return rejected(r.error);
  const { kind, subjectKey, text: summary } = r.value;
  // The kind and the key come from the browser: only the subject of an alert gets a sentence.
  const alert = await supabase.from("alerts").select("dedupe_key").eq("subject_kind", kind).eq("subject_key", subjectKey).limit(1);
  if (alert.error) return rejected(dbError(alert.error)!);
  if (!alert.data.length) return rejected("Esa alerta ya no existe. Recarga la página.");
  const { error } = await supabase.rpc("admin_set_alert_summary", { p_kind: kind, p_subject_key: subjectKey, p_text: summary });
  if (error?.code === "23514") return rejected(`Descripción: la base de datos la ha rechazado (máximo ${SUMMARY_MAX} caracteres).`);
  if (error) return rejected(dbError(error)!);
  updateTag(CACHE_TAGS.alerts);
  const name = summary === null ? "Se ha quitado la descripción escrita a mano." : "Descripción guardada.";
  return { form: null, error: null, saved: { id: subjectKey, name } };
}

export async function requestChannel(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ajustes/fuentes";
  const key = formKey("channel");
  const r = parseChannelRequest(form);
  if (!r.ok) return reject(path, key, form, r);
  const { error } = await supabase.from("youtube_channel_requests").insert(r.value);
  await finishForm(path, key, form, error, `Canal ${r.value.handle} pendiente: se resolverá en la próxima ejecución de youtube-sync.`, [], {
    "23505": ["handle", "Handle: ya hay una petición pendiente para ese canal."],
  });
}

export async function cancelChannelRequest(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ajustes/fuentes";
  const { error } = await supabase.from("youtube_channel_requests").delete().eq("handle", text(form, "handle"));
  await finish(path, error, "Petición de canal cancelada.");
}

export async function toggleChannel(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ajustes/fuentes";
  const { error } = await supabase
    .from("youtube_channels")
    .update({ enabled: form.get("enabled") === "true" })
    .eq("channel_id", text(form, "channel_id"));
  await finish(path, error, "Canal actualizado.");
}

export async function removeChannel(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ajustes/fuentes";
  const { error } = await supabase.from("youtube_channels").delete().eq("channel_id", text(form, "channel_id"));
  await finish(path, error, "Canal quitado junto con sus vídeos y alertas.", [CACHE_TAGS.alerts]);
}

export async function saveCatalog(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ajustes/fuentes";
  const original = text(form, "original_id");
  const key = formKey("catalog", original);
  const r = parseCatalog(form);
  if (!r.ok) return reject(path, key, form, r);
  const { id, ...rest } = r.value;
  const { error } = original
    ? await supabase.from("catalog_sources").update(rest).eq("id", original)
    : await supabase.from("catalog_sources").insert({ id, ...rest });
  const ok = original ? "Catálogo actualizado." : "Catálogo añadido: se leerá en la próxima ejecución.";
  await finishForm(path, key, form, error, ok, [CACHE_TAGS.alerts], {
    "23505": ["id", "Identificador: ya existe un catálogo con ese identificador."],
  });
}

export async function removeCatalog(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ajustes/fuentes";
  const { error } = await supabase.from("catalog_sources").delete().eq("id", text(form, "id"));
  await finish(path, error, "Catálogo quitado junto con sus apps y alertas.", [CACHE_TAGS.alerts]);
}

export async function setAlertHidden(form: FormData) {
  const supabase = await adminClient();
  const key = text(form, "dedupe_key");
  // Only the plain form follows the redirect: the page opens the day of this alert and goes to its row.
  const path = `/admin/ajustes/alertas?${new URLSearchParams({ alerta: key })}#alerta-${encodeURIComponent(key)}`;
  const hidden = form.get("hidden") === "true";
  const { error } = await supabase.from("alerts").update({ hidden }).eq("dedupe_key", key);
  await finish(path, error, hidden ? "Alerta oculta." : "Alerta visible de nuevo.", [CACHE_TAGS.alerts]);
}

// ---- ranking (RF17) --------------------------------------------------------------------------

export async function saveScoreSettings(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ajustes/ranking";
  const key = formKey("ranking");
  const r = parseScoreSettings(form);
  if (!r.ok) return reject(path, key, form, r);
  const { error } = await supabase.from("score_settings").update(r.value).eq("id", 1);
  await finishForm(path, key, form, error, "Pesos del ranking guardados: la portada ya usa los nuevos.", [CACHE_TAGS.ranking], {
    // The column keeps two decimals: three thirds pass the form and do not add up in the database.
    score_settings_weights_sum: ["w_stars", "Pesos: con dos decimales deben sumar 1."],
  });
}

// ---- search (SPEC007 / RF5) ------------------------------------------------------------------

export async function saveSearchSettings(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ajustes/busqueda";
  const key = formKey("search");
  const r = parseSearchSettings(form);
  if (!r.ok) return reject(path, key, form, r);
  const { error } = await supabase.from("search_settings").update(r.value).eq("id", 1);
  await finishForm(path, key, form, error, "Ajustes de búsqueda guardados.", [CACHE_TAGS.search], {
    search_settings_overlap_lt_max: ["chunk_overlap_tokens"],
  });
}

// ---- latest firmware (SPEC011 / RF8) ---------------------------------------------------------

export async function saveFirmwareInfo(form: FormData) {
  const supabase = await adminClient();
  const path = "/admin/ajustes/firmware";
  const key = formKey("firmware-info");
  const r = parseFirmwareInfo(form, todayMadrid());
  if (!r.ok) return reject(path, key, form, r);
  const { error } = await supabase.from("firmware_info").update(r.value).eq("id", 1);
  await finishForm(path, key, form, error, "Último firmware guardado.", [CACHE_TAGS.radar], {
    firmware_info_source_url_legal: ["latest_source_url"],
  });
}
