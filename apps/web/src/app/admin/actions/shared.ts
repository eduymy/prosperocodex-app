import "server-only";
import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/admin/access";
import { getAdminAccess } from "@/lib/admin/auth";
import { activeSlugs } from "@/lib/categories";
import { getCategories } from "@/lib/get-categories";
import { CACHE_TAGS } from "@/lib/cache-tags";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { text, type Result } from "@/lib/admin/validation";

/**
 * Helpers shared by the server actions of the panel. This module has no "use server" on purpose:
 * with it, every exported helper would become a public action.
 */

export type Tag = (typeof CACHE_TAGS)[keyof typeof CACHE_TAGS];

export function back(path: string, message: { ok: string } | { error: string }): never {
  const [url, hash] = path.split("#");
  const [base, query = ""] = url.split("?");
  const params = new URLSearchParams(query);
  params.delete("ok");
  params.delete("error");
  params.delete("lote");
  if ("ok" in message) params.set("ok", message.ok);
  else params.set("error", message.error);
  redirect(`${base}?${params.toString()}${hash ? `#${hash}` : ""}`);
}

export async function adminClient() {
  const access = await getAdminAccess();
  if (access.status === "anonymous") redirect("/admin/login");
  if (access.status !== "admin") redirect("/admin");
  return getAdminSupabase();
}

/** Where to come back: the page that sent the form (only /admin paths). */
export const returnTo = (form: FormData, fallback: string) => safeNext(text(form, "return_to") || fallback);

// SPEC011: translation of the database errors of the firmware tables (codes defined in *_firmware_admin.sql).
// SQLSTATE codes raised by the firmware triggers (message starts with "firmware_verified_future" / "firmware_repo_not_tracked").
const FW_VERIFIED_FUTURE_CODE = "FW001";
const FW_REPO_NOT_TRACKED_CODE = "FW002";
// CHECK constraint names (PostgREST puts them in the message of a 23514 error).
const CHECK_MESSAGES: [constraint: string, message: string][] = [
  ["firmware_compat_source_url_legal", "Fuente: apunta a un dominio prohibido (regla legal)."],
  ["firmware_info_source_url_legal", "Fuente: apunta a un dominio prohibido (regla legal)."],
  ["firmware_compat_range_check", "Firmware: el mínimo no puede ser mayor que el máximo."],
  ["firmware_compat_bounds_check", "Firmware: indica al menos el mínimo o el máximo."],
  ["search_settings_overlap_lt_max", "Solape (tokens): debe ser menor que el tamaño del fragmento."],
];

export function dbError(error: { message: string; code?: string } | null): string | null {
  if (!error) return null;
  if (error.code === FW_VERIFIED_FUTURE_CODE || error.message.includes("firmware_verified_future")) {
    return "Fecha de verificación: no puede ser futura.";
  }
  if (error.code === FW_REPO_NOT_TRACKED_CODE || error.message.includes("firmware_repo_not_tracked")) {
    return "Repositorio: debe ser un repo seguido (añádelo en Repos).";
  }
  // SPEC033 / D4: raised by the trigger of `alert_types`.
  if (error.code === "AL001") return "Este tipo viene de serie y no se puede borrar: puedes desactivarlo.";
  if (error.code === "23503" && error.message.includes("firmware_compat_kind_fkey")) {
    return "Tipo: esa categoría ya no existe. Recarga la página.";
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

export async function finish(path: string, error: { message: string; code?: string } | null, ok: string, tags: Tag[] = []) {
  const message = dbError(error);
  if (message) back(path, { error: message });
  for (const tag of tags) updateTag(tag);
  back(path, { ok });
}

export const CATEGORIES_ERROR = "No se han podido cargar las categorías. Inténtalo de nuevo.";

/**
 * SPEC016: slugs a form may submit, read from the database. `all` includes the disabled ones, for forms
 * that keep an existing value (a repo or an alert setting that already uses a disabled category, D6).
 */
export async function categorySlugs(path: string, scope: "active" | "all"): Promise<string[]> {
  const r = await getCategories();
  if (!r.ok) back(path, { error: CATEGORIES_ERROR });
  return scope === "active" ? activeSlugs(r.categories) : r.categories.map((c) => c.slug);
}

export function invalid<T>(path: string, r: Result<T>): asserts r is { ok: true; value: T } {
  if (!r.ok) back(path, { error: r.error });
}
