/** SPEC020 / RF1 — Pure helpers of `/admin/actividad`: ingestion runs and change history. */

import { pageOf } from "./format";

/** Jobs that record a run (`workers/cli.py`), with what each one does. */
export const JOBS = [
  ["github-sync", "Sincronizar repos de GitHub"],
  ["github-discover", "Buscar repos candidatos"],
  ["catalog-sync", "Leer catálogos homebrew"],
  ["youtube-sync", "Leer canales de YouTube"],
  ["alerts-build", "Generar alertas"],
  ["index", "Indexar para el buscador"],
] as const;

const ERROR_LIMIT = 160;

/**
 * One readable line of a run error, plus the full text when the line leaves something out.
 * A Python traceback says what happened in its last line, anything else in its first.
 */
export function summarizeError(error: string | null): { summary: string; full: string | null } | null {
  const text = error?.trim();
  if (!text) return null;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const line = text.startsWith("Traceback") ? lines[lines.length - 1] : lines[0];
  const summary = line.length > ERROR_LIMIT ? `${line.slice(0, ERROR_LIMIT)}…` : line;
  return { summary, full: summary === text ? null : text };
}

/** Audited tables and how the panel calls them. The keys are the values of `?tabla=`. */
export const TABLE_LABELS: Record<string, string> = {
  github_repos: "Repos seguidos",
  github_candidates: "Candidatos",
  repo_categories: "Categorías",
  firmware_compat: "Matriz de firmware",
  firmware_info: "Último firmware y caducidad",
  firmware_signal_dismissals: "Señales descartadas",
  firmware_detected_dismissals: "Detectado descartado",
  firmware_reviews: "Decisiones «Sigue sin soporte» de firmware",
  github_discovery_settings: "Ajustes de descubrimiento",
  github_topic_groups: "Grupos de topics",
  github_text_queries: "Búsquedas de texto",
  youtube_channel_requests: "Canales por resolver",
  youtube_channels: "Canales de YouTube",
  catalog_sources: "Catálogos",
  alert_settings: "Ajustes de alertas",
  alert_types: "Tipos de alerta",
  alerts: "Alertas",
  alert_summaries: "Descripciones de alertas",
  score_settings: "Pesos del ranking",
  search_settings: "Ajustes de búsqueda",
};

export const tableLabel = (table: string): string => TABLE_LABELS[table] ?? table;

export type AuditRow = {
  table_name: string;
  row_key: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
};

/** Columns of the audited row that name the changed element, best first. */
const SUBJECT_COLUMNS: Record<string, string[]> = {
  github_repos: ["full_name"],
  github_candidates: ["full_name"],
  repo_categories: ["label"],
  firmware_compat: ["name"],
  firmware_detected_dismissals: ["repo_full_name"],
  firmware_reviews: ["name"],
  github_topic_groups: ["name"],
  github_text_queries: ["query"],
  youtube_channel_requests: ["name", "handle"],
  youtube_channels: ["name", "handle"],
  catalog_sources: ["name"],
  alert_types: ["label"],
  alerts: ["title"],
  alert_summaries: ["subject_key"],
};

/** Tables with a single row: their key ("1") says nothing. */
const SINGLETONS = ["alert_settings", "firmware_info", "github_discovery_settings", "score_settings", "search_settings"];

/** What was changed, taken from the audit row itself (`after`, or `before` for a delete). */
export function auditSubject({ table_name, row_key, before, after }: AuditRow): string | null {
  if (SINGLETONS.includes(table_name)) return null;
  const row = after ?? before ?? {};
  for (const column of SUBJECT_COLUMNS[table_name] ?? []) {
    const value = row[column];
    if (typeof value === "string" && value.trim()) return value;
  }
  return row_key;
}

/** `?tabla=` and `?pagina=`: unknown or repeated values are ignored. */
export function historyParams(params: Record<string, string | string[] | undefined>): { table: string | null; page: number } {
  const table = typeof params.tabla === "string" && Object.hasOwn(TABLE_LABELS, params.tabla) ? params.tabla : null;
  const { page } = pageOf(params.pagina);
  // A huge number would not fit in the range of the query.
  return { table, page: page > 100_000 ? 1 : page };
}

/** Link to a page of the history, which lands on the history and not on the top. */
export function historyHref(table: string | null, page: number): string {
  const query = new URLSearchParams();
  if (table) query.set("tabla", table);
  if (page > 1) query.set("pagina", String(page));
  const search = query.toString();
  return `/admin/actividad${search ? `?${search}` : ""}#historial`;
}
