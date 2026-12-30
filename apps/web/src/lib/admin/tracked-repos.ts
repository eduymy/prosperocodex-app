/** SPEC030 / RF1, D10 — Pure logic of the list of followed repos: origin, filters and messages. */
import { pageOf } from "./format";

export const ORIGINS = [
  ["manual", "A mano"],
  ["candidate", "Candidato"],
  ["catalog", "Catálogo"],
] as const;
export type Origin = (typeof ORIGINS)[number][0];

export const originLabel = (origin: string) => ORIGINS.find(([value]) => value === origin)?.[1] ?? origin;

export const TRACKED_PAGE_SIZE = 50;

export type TrackedFilters = { q: string; origin: Origin | ""; page: number };

/** `q`, `origen` and `pagina` of /admin/repos; anything else is ignored. */
export function trackedFilters(params: Record<string, string | string[] | undefined>): TrackedFilters {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const origin = ORIGINS.find(([value]) => value === first(params.origen))?.[0] ?? "";
  return { q: first(params.q).trim().slice(0, 100), origin, page: pageOf(params.pagina).page };
}

export function trackedHref({ q, origin, page }: TrackedFilters): string {
  const params = new URLSearchParams({ estado: "seguidos" });
  if (q) params.set("q", q);
  if (origin) params.set("origen", origin);
  if (page > 1) params.set("pagina", String(page));
  return `/admin/repos?${params}`;
}

/** Text of an `ilike` filter: what was typed is not a pattern. */
export const likePattern = (q: string) => `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;

export function untrackMessage(origin: string | null): string {
  const base = "Repo retirado: sus documentos se quitan en la próxima sincronización.";
  return origin === "catalog" ? `${base} No volverá a entrar solo desde el catálogo.` : base;
}
