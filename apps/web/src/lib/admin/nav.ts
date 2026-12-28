/** SPEC020 / RF1 and RF7 — Sections of the panel menu and of the settings. */

export const SECTIONS = [
  ["/admin", "Inicio"],
  ["/admin/repos", "Repos"],
  ["/admin/firmware", "Firmware"],
  ["/admin/ajustes", "Ajustes"],
  ["/admin/actividad", "Actividad"],
] as const;

/** Whether a menu entry is the current one. The review queues (`/admin/revisar/*`) belong to Inicio. */
export function isSectionActive(href: string, pathname: string): boolean {
  const inside = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
  if (href === "/admin") return pathname === href || inside("/admin/revisar");
  return inside(href);
}

export const SETTINGS_SECTIONS = [
  ["categorias", "Categorías", "Las categorías de los repos: etiqueta, icono, palabras clave y tipo de radar."],
  ["descubrimiento", "Descubrimiento", "Cómo se buscan en GitHub los repos candidatos."],
  ["alertas", "Alertas", "Qué genera una alerta, cuánto dura y cuáles se ocultan."],
  ["fuentes", "Fuentes", "Canales de YouTube y catálogos homebrew que se leen."],
  ["ranking", "Ranking", "Los pesos con los que se ordena la actividad de las apps."],
  ["busqueda", "Búsqueda", "El buscador, el indexador y las transcripciones de vídeo."],
  ["firmware", "Firmware", "El último firmware publicado y cuándo caduca una verificación."],
] as const;
export type SettingsSlug = (typeof SETTINGS_SECTIONS)[number][0];
