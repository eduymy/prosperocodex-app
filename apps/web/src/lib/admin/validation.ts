import { isAlertTone, isAlertTypeIcon } from "../alert-type-icons";
import { format, parse } from "../firmware";
import { VERIFIED_STATES } from "../radar";
import { isSummaryKind, SUMMARY_MAX, type SummaryKind } from "./alert-summaries";
import { alertTypeId } from "./alert-types";

/** SPEC006 / RF11 — Validation of the admin forms (pure; errors name the field, in Spanish). */

/** `field`: name of the form field that failed, when the settings forms can point at it (SPEC020). */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string; field?: string };

const ok = <T,>(value: T): Result<T> => ({ ok: true, value });
const fail = (error: string, field?: string): Result<never> => ({ ok: false, error, ...(field && { field }) });
const at = (r: Result<unknown>, field: string): Result<never> => ({ ok: false, error: r.ok ? "" : r.error, field });

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const TOPIC = /^[a-z0-9_-]+(\+[a-z0-9_-]+)*$/;
const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
const PATH = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;
const HANDLE = /^@[A-Za-z0-9._-]{3,100}$/;

type Form = { get(name: string): FormDataEntryValue | null; getAll(name: string): FormDataEntryValue[] };

/** Trimmed value of a field. Forms send line breaks as CRLF, but `maxLength` counts each one as a single character. */
export const text = (form: Form, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "";
};

/** One item per line (or comma), trimmed, without empty ones or duplicates. */
export function lines(value: string, separator: RegExp = /\r?\n/): string[] {
  return [...new Set(value.split(separator).map((s) => s.trim()).filter(Boolean))];
}

function int(form: Form, name: string, label: string, min: number, max = Number.MAX_SAFE_INTEGER): Result<number> {
  const raw = text(form, name);
  if (!/^-?\d+$/.test(raw)) return fail(`${label}: debe ser un número entero`, name);
  const n = Number(raw);
  if (n < min || n > max) {
    return fail(max === Number.MAX_SAFE_INTEGER ? `${label}: debe ser al menos ${min}` : `${label}: debe estar entre ${min} y ${max}`, name);
  }
  return ok(n);
}

function decimal(form: Form, name: string, label: string, min: number, max: number, minExclusive = false): Result<number> {
  const raw = text(form, name).replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(raw)) return fail(`${label}: debe ser un número`, name);
  const n = Number(raw);
  if ((minExclusive ? n <= min : n < min) || n > max) {
    return fail(`${label}: debe estar entre ${min} y ${max}${minExclusive ? " (sin incluir " + min + ")" : ""}`, name);
  }
  return ok(n);
}

const checked = (form: Form, name: string) => form.get(name) === "on";

function collect<T extends Record<string, unknown>>(parts: { [K in keyof T]: Result<T[K]> }): Result<T> {
  const value = {} as T;
  for (const key of Object.keys(parts) as (keyof T)[]) {
    const r = parts[key];
    if (!r.ok) return r;
    value[key] = r.value;
  }
  return ok(value);
}

// ---- candidates and repos (RF13, RF14) -------------------------------------------------------

/** SPEC016: `validSlugs` comes from the database (see `getCategories`), so this stays pure. */
export function parseCategory(form: Form, validSlugs: readonly string[]): Result<string> {
  const c = text(form, "category");
  return validSlugs.includes(c) ? ok(c) : fail("Categoría: elige una de la lista");
}

// ---- categories (SPEC016 / RF4) --------------------------------------------------------------

export type CategoryForm = {
  label: string;
  icon: string;
  hue: number;
  keywords: string[];
  sort_order: number;
  enabled: boolean;
};

/** Same limit as the CHECKs of `repo_categories` (slug: kebab-case, at most 40 characters). */
export function parseCategorySlug(form: Form): Result<string> {
  const slug = text(form, "slug");
  if (!KEBAB.test(slug) || slug.length > 40) return fail("Identificador: en minúsculas y con guiones (kebab-case), máximo 40 caracteres", "slug");
  return ok(slug);
}

/** `validIcons` is the closed list of icon keys of the web (D5), so this stays pure. The slug is not part of the value. */
export function parseCategoryForm(form: Form, validIcons: readonly string[]): Result<CategoryForm> {
  const label = text(form, "label");
  if (!label || label.length > 40) return fail("Etiqueta: obligatoria, máximo 40 caracteres", "label");
  const icon = text(form, "icon");
  if (!validIcons.includes(icon)) return fail("Icono: elige uno de la lista", "icon");
  const hue = int(form, "hue", "Tono", 0, 359);
  if (!hue.ok) return hue;
  const sort_order = int(form, "sort_order", "Orden", -100000, 100000);
  if (!sort_order.ok) return sort_order;
  const keywords = lines(text(form, "keywords").toLowerCase(), /[\r\n,]+/);
  const tooLong = keywords.filter((k) => k.length > 40);
  if (tooLong.length) return fail(`Palabras clave: máximo 40 caracteres cada una (${tooLong[0]}…)`, "keywords");
  return ok({ label, icon, hue: hue.value, keywords, sort_order: sort_order.value, enabled: checked(form, "enabled") });
}

export function parseReason(form: Form): Result<string> {
  const r = text(form, "reason");
  if (!r) return fail("Motivo: es obligatorio al ignorar");
  if (r.length > 300) return fail("Motivo: máximo 300 caracteres");
  return ok(r);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseUuid(form: Form, name: string): Result<string> {
  const value = text(form, name);
  return UUID.test(value) ? ok(value) : fail("Identificador: no es válido");
}

export function parseIds(form: Form): Result<string[]> {
  const ids = form.getAll("id").filter((v): v is string => typeof v === "string" && UUID.test(v));
  return ids.length ? ok([...new Set(ids)]) : fail("Selección: marca al menos un candidato");
}

/** SPEC016 / RF5: repos ticked in the category-suggestion preview (field `repo_id`). */
export function parseRepoIds(form: Form): Result<string[]> {
  const ids = form.getAll("repo_id").filter((v): v is string => typeof v === "string" && UUID.test(v));
  return ids.length ? ok([...new Set(ids)]) : fail("Selección: marca al menos un repo");
}

// ---- discovery (RF15) ------------------------------------------------------------------------

export type DiscoverySettings = {
  max_age_days: number;
  max_results_per_query: number;
  min_stars: number;
  summary_limit: number;
  queue_min_stars: number;
  sensitive_terms: string[];
  lure_phrases: string[];
};

/** `match_normalize` of the database: lower case, accents folded, every run of other characters one space. */
export function normalizeTerm(value: string): string {
  return value
    .toLowerCase()
    .replace(/[áàäéèëíìïóòöúùüñç]/g, (c) => "aaaeeeiiiooouuunc"["áàäéèëíìïóòöúùüñç".indexOf(c)])
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Same limits as `valid_match_terms`: at most 100 terms of 3 (once normalized) to 100 characters. One per line. */
function matchTerms(form: Form, name: string, label: string): Result<string[]> {
  const terms = lines(text(form, name).toLowerCase());
  if (terms.length > 100) return fail(`${label}: máximo 100 (hay ${terms.length})`, name);
  const short = terms.find((t) => normalizeTerm(t).length < 3);
  if (short !== undefined) return fail(`${label}: «${short}» es demasiado corto, mínimo 3 letras o números`, name);
  const long = terms.find((t) => [...t].length > 100);
  if (long !== undefined) return fail(`${label}: máximo 100 caracteres cada uno («${long.slice(0, 40)}…»)`, name);
  return ok(terms);
}

export const parseDiscoverySettings = (form: Form) =>
  collect<DiscoverySettings>({
    max_age_days: int(form, "max_age_days", "Antigüedad máxima (días)", 1),
    max_results_per_query: int(form, "max_results_per_query", "Resultados por búsqueda", 1, 1000),
    min_stars: int(form, "min_stars", "Estrellas mínimas para buscar", 0),
    summary_limit: int(form, "summary_limit", "Candidatos en el resumen", 1),
    queue_min_stars: int(form, "queue_min_stars", "Estrellas para entrar en la cola", 0, 100000),
    sensitive_terms: matchTerms(form, "sensitive_terms", "Términos sensibles"),
    lure_phrases: matchTerms(form, "lure_phrases", "Frases de cebo"),
  });

export type TopicGroup = { name: string; sensitive: boolean; topics: string[]; enabled: boolean };

export function parseTopicGroup(form: Form): Result<TopicGroup> {
  const name = text(form, "name");
  if (!KEBAB.test(name)) return fail("Nombre: en minúsculas y con guiones (kebab-case)", "name");
  const topics = lines(text(form, "topics").toLowerCase(), /[\s,]+/);
  if (!topics.length) return fail("Topics: añade al menos uno", "topics");
  const bad = topics.filter((t) => !TOPIC.test(t));
  if (bad.length) return fail(`Topics: no válidos: ${bad.join(", ")} (usa a o a+b)`, "topics");
  return ok({ name, sensitive: checked(form, "sensitive"), topics, enabled: checked(form, "enabled") });
}

export function parseTextQuery(form: Form): Result<{ query: string; enabled: boolean }> {
  const query = text(form, "query");
  if (query.length < 3 || query.length > 200) return fail("Búsqueda: entre 3 y 200 caracteres", "query");
  return ok({ query, enabled: checked(form, "enabled") });
}

// ---- sentences of the alerts (SPEC035 / RF6) ---------------------------------------------------

export type AlertSummaryForm = { kind: SummaryKind; subjectKey: string; text: string | null };

// The same domains as the check of the automatic sentences (`workers/index/summaries.py`).
const LINK_IN_TEXT = /https?:|www\.|\b[\w-]+\.(com|net|org|io|nz|to|me|gg|co|dev|app|ru|es|xyz|site|ly|be|tv|info|cc|sh|link|online|top)\b/i;
const HTML_IN_TEXT = /<[/!a-z]|&#?\w+;/i;

/** `op=auto` goes back to the automatic sentence (`text: null`), whatever the field holds. */
export function parseAlertSummary(form: Form): Result<AlertSummaryForm> {
  const kind = text(form, "kind");
  const subjectKey = text(form, "subject_key");
  if (!isSummaryKind(kind) || !subjectKey) return fail("Alerta: no válida. Recarga la página.");
  if (text(form, "op") === "auto") return ok({ kind, subjectKey, text: null });
  const summary = text(form, "summary");
  if (!summary) return fail("Descripción: escribe una frase. Para quitar la escrita a mano, usa «Volver a la automática».", "summary");
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(summary)) return fail("Descripción: tiene que ir en una sola línea.", "summary");
  // Counted as the database does: by characters, not by UTF-16 units.
  if ([...summary].length > SUMMARY_MAX) return fail(`Descripción: como máximo ${SUMMARY_MAX} caracteres.`, "summary");
  if (LINK_IN_TEXT.test(summary)) return fail("Descripción: no puede llevar enlaces ni direcciones web.", "summary");
  if (HTML_IN_TEXT.test(summary)) return fail("Descripción: no puede llevar HTML.", "summary");
  return ok({ kind, subjectKey, text: summary });
}

// ---- alerts (RF16) ---------------------------------------------------------------------------

export type AlertSettings = {
  alert_ttl_days: number;
  half_life_hours: number;
  first_run_days: number;
  youtube_max_results: number;
  release_alert_categories: string[];
  ps5_terms: string[];
  other_platform_terms: string[];
};

export function parseAlertSettings(form: Form, validSlugs: readonly string[]): Result<AlertSettings> {
  const base = collect({
    alert_ttl_days: int(form, "alert_ttl_days", "Días que dura una alerta", 1, 365),
    half_life_hours: decimal(form, "half_life_hours", "Vida media (horas)", 0, 9999, true),
    first_run_days: int(form, "first_run_days", "Antigüedad máxima de vídeos (días)", 1, 365),
    youtube_max_results: int(form, "youtube_max_results", "Vídeos por canal", 1, 50),
  });
  if (!base.ok) return base;
  const categories = form.getAll("release_alert_categories").filter((v): v is string => typeof v === "string");
  const badCat = categories.filter((c) => !validSlugs.includes(c));
  if (badCat.length) return fail(`Categorías con alerta: no válidas: ${badCat.join(", ")}`, "release_alert_categories");
  const ps5 = lines(text(form, "ps5_terms").toLowerCase());
  if (!ps5.length) return fail("Términos de PS5: añade al menos uno", "ps5_terms");
  return ok({
    ...base.value,
    release_alert_categories: [...new Set(categories)],
    ps5_terms: ps5,
    other_platform_terms: lines(text(form, "other_platform_terms").toLowerCase()),
  });
}

export type AlertTypeForm = {
  label: string;
  icon: string;
  tone: string;
  keywords: string[];
  phrases: string[];
  priority: number;
  weight: number;
  enabled: boolean;
};

/** SPEC033 / RF3 — The identifier is not part of the value: it is never edited. */
export function parseAlertType(form: Form): Result<AlertTypeForm> {
  const label = text(form, "label");
  if (!label || label.length > 60) return fail("Nombre: obligatorio, máximo 60 caracteres", "label");
  const icon = text(form, "icon");
  if (!isAlertTypeIcon(icon)) return fail("Icono: elige uno de la lista", "icon");
  const tone = text(form, "tone");
  if (!isAlertTone(tone)) return fail("Tono: elige uno de la lista", "tone");
  const priority = int(form, "priority", "Prioridad", 1, 10000);
  if (!priority.ok) return priority;
  const weight = decimal(form, "weight", "Peso", 0, 99.99, true);
  if (!weight.ok) return weight;
  return ok({
    label,
    icon,
    tone,
    keywords: lines(text(form, "keywords").toLowerCase()),
    phrases: lines(text(form, "phrases").toLowerCase()),
    priority: priority.value,
    weight: weight.value,
    enabled: checked(form, "enabled"),
  });
}

/** A new type also takes its identifier from the name. */
export function parseNewAlertType(form: Form): Result<AlertTypeForm & { type: string }> {
  const r = parseAlertType(form);
  if (!r.ok) return r;
  const type = alertTypeId(r.value.label);
  if (!type) return fail("Nombre: debe incluir alguna letra (de la a a la z) o un número, porque de él sale el identificador", "label");
  return ok({ type, ...r.value });
}

export function parseChannelRequest(form: Form): Result<{ handle: string; name: string; review_note: string }> {
  const raw = text(form, "handle");
  const handle = raw.startsWith("@") ? raw : `@${raw}`;
  if (!HANDLE.test(handle)) return fail("Handle: con el formato @canal", "handle");
  const name = text(form, "name");
  if (!name) return fail("Nombre: es obligatorio", "name");
  const review_note = text(form, "review_note");
  if (!review_note) return fail("Motivo de admisión: es obligatorio (criterio legal, D10 de SPEC005)", "review_note");
  return ok({ handle, name, review_note });
}

export type CatalogForm = { id: string; kind: "prosperostore" | "payload_manager"; name: string; repo: string; path: string; enabled: boolean; review_note: string };

export function parseCatalog(form: Form): Result<CatalogForm> {
  const id = text(form, "id");
  if (!KEBAB.test(id)) return fail("Identificador: en minúsculas y con guiones (kebab-case)", "id");
  const kind = text(form, "kind");
  if (kind !== "prosperostore" && kind !== "payload_manager") return fail("Tipo: elige ProsperoStore o Payload Manager", "kind");
  const name = text(form, "name");
  if (!name) return fail("Nombre: es obligatorio", "name");
  const repo = text(form, "repo").replace(/^https:\/\/github\.com\//, "").replace(/\/$/, "");
  if (!REPO.test(repo)) return fail("Repositorio: con el formato propietario/nombre de GitHub", "repo");
  const path = text(form, "path").replace(/^\/+|\/+$/g, "");
  if (!PATH.test(path) || path.split("/").includes("..")) return fail("Ruta: relativa al repo, sin ..", "path");
  const review_note = text(form, "review_note");
  if (!review_note) return fail("Motivo de admisión: es obligatorio (criterio legal, D10 de SPEC005)", "review_note");
  return ok({ id, kind, name, repo, path, enabled: checked(form, "enabled"), review_note });
}

// ---- ranking (RF17) --------------------------------------------------------------------------

export type ScoreSettings = {
  w_stars: number;
  w_commits: number;
  w_recency: number;
  recency_half_life_days: number;
  fallback_factor: number;
  trend_window_days: number;
};

export function parseScoreSettings(form: Form): Result<ScoreSettings> {
  const r = collect<ScoreSettings>({
    w_stars: decimal(form, "w_stars", "Peso de estrellas", 0, 1),
    w_commits: decimal(form, "w_commits", "Peso de commits", 0, 1),
    w_recency: decimal(form, "w_recency", "Peso de recencia", 0, 1),
    recency_half_life_days: decimal(form, "recency_half_life_days", "Vida media de la recencia (días)", 0, 9999, true),
    fallback_factor: decimal(form, "fallback_factor", "Factor sin releases", 0, 1),
    trend_window_days: int(form, "trend_window_days", "Ventana de tendencia (días)", 1, 365),
  });
  if (!r.ok) return r;
  const sum = Math.round((r.value.w_stars + r.value.w_commits + r.value.w_recency) * 100) / 100;
  if (sum !== 1) return fail(`Pesos: deben sumar 1 (ahora suman ${sum.toString().replace(".", ",")})`, "w_stars");
  return r;
}

// ---- search (SPEC007 / RF5) ------------------------------------------------------------------

export type SearchSettings = {
  decay_half_life_days: number;
  decay_floor: number;
  stale_warning_days: number;
  max_chunks_per_doc: number;
  chunk_max_tokens: number;
  chunk_overlap_tokens: number;
  llm_firmware_max_calls_per_run: number;
  transcripts_enabled: boolean;
  transcript_max_minutes_per_day: number;
  transcript_max_video_minutes: number;
  transcript_max_attempts: number;
};

/**
 * Same limits as the CHECKs of `search_settings` (columns are numeric(4,2) / numeric(6,2)).
 * The settings of the embeddings keep their columns, but the panel no longer edits them (SPEC009 / RF9).
 */
export function parseSearchSettings(form: Form): Result<SearchSettings> {
  const r = collect<SearchSettings>({
    decay_half_life_days: decimal(form, "decay_half_life_days", "Vida media (días)", 0, 9999, true),
    decay_floor: decimal(form, "decay_floor", "Suelo de la antigüedad", 0, 1),
    stale_warning_days: int(form, "stale_warning_days", "Aviso de fuente antigua (días)", 1, 3650),
    max_chunks_per_doc: int(form, "max_chunks_per_doc", "Fragmentos por documento", 1, 20),
    chunk_max_tokens: int(form, "chunk_max_tokens", "Tamaño del fragmento (tokens)", 1, 8000),
    chunk_overlap_tokens: int(form, "chunk_overlap_tokens", "Solape (tokens)", 0, 8000),
    llm_firmware_max_calls_per_run: int(form, "llm_firmware_max_calls_per_run", "Llamadas de firmware con IA por ejecución", 0, 100000),
    // SPEC008 / RF5: minimums equal to the CHECKs; the maximums only keep the value inside an int column.
    transcripts_enabled: ok(checked(form, "transcripts_enabled")),
    transcript_max_minutes_per_day: int(form, "transcript_max_minutes_per_day", "Minutos de vídeo al día", 1, 100000),
    transcript_max_video_minutes: int(form, "transcript_max_video_minutes", "Minutos máximos por vídeo", 1, 10000),
    transcript_max_attempts: int(form, "transcript_max_attempts", "Intentos por vídeo", 1, 100),
  });
  if (!r.ok) return r;
  if (r.value.chunk_overlap_tokens >= r.value.chunk_max_tokens) {
    return fail("Solape (tokens): debe ser menor que el tamaño del fragmento", "chunk_overlap_tokens");
  }
  return r;
}

// ---- firmware matrix (SPEC011 / RF8) ---------------------------------------------------------

/** SPEC028 / D10: "patched" is no longer saved; the database still admits it. */
export const FIRMWARE_STATES = VERIFIED_STATES;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function version(raw: string, label: string): Result<number> {
  try {
    return ok(parse(raw.replace(",", ".")));
  } catch {
    return fail(`${label}: no es una versión válida (por ejemplo 13.60)`);
  }
}

function httpsUrl(raw: string, label: string): Result<string> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return fail(`${label}: no es una URL válida`);
  }
  if (url.protocol !== "https:") return fail(`${label}: debe empezar por https://`);
  if (raw.length > 500) return fail(`${label}: máximo 500 caracteres`);
  return ok(raw);
}

/** A real calendar day (YYYY-MM-DD) that is not after `today` (YYYY-MM-DD, Madrid). */
function pastDate(raw: string, label: string, today: string): Result<string> {
  if (!DATE.test(raw) || new Date(`${raw}T00:00:00Z`).toISOString().slice(0, 10) !== raw) {
    return fail(`${label}: fecha no válida (AAAA-MM-DD)`);
  }
  if (raw > today) return fail(`${label}: no puede ser futura`);
  return ok(raw);
}

export type FirmwareEntryForm = {
  id: string;
  name: string;
  /** Slug of a repo category (SPEC023 / D6). */
  kind: string;
  repo_full_name: string | null;
  /** `null`: "up to max" (SPEC023 / D5). At least one of the two limits is set. */
  firmware_min: number | null;
  firmware_max: number | null;
  state: (typeof FIRMWARE_STATES)[number];
  source_url: string;
  verified_at: string;
  notes: string | null;
};

/**
 * `today` is the current day in Europe/Madrid (YYYY-MM-DD); `kinds`, the slugs of every category.
 * An empty max means "and later", an empty min "up to max".
 */
export function parseFirmwareEntry(form: Form, today: string, kinds: readonly string[]): Result<FirmwareEntryForm> {
  const id = text(form, "id");
  if (!KEBAB.test(id) || id.length > 60) return fail("Identificador: en minúsculas y con guiones (kebab-case)");
  const name = text(form, "name");
  if (!name || name.length > 100) return fail("Nombre: obligatorio, máximo 100 caracteres");
  const kind = text(form, "kind");
  if (!kinds.includes(kind)) return fail("Tipo: elige una categoría de la lista");
  const repo = text(form, "repo_full_name");
  if (repo && !REPO.test(repo)) return fail("Repositorio: con el formato propietario/nombre de GitHub");
  const rawMin = text(form, "firmware_min");
  const min = rawMin ? version(rawMin, "Firmware mínimo") : ok(null);
  if (!min.ok) return min;
  const rawMax = text(form, "firmware_max");
  const max = rawMax ? version(rawMax, "Firmware máximo") : ok(null);
  if (!max.ok) return max;
  if (min.value === null && max.value === null) return fail("Firmware: indica al menos el mínimo o el máximo");
  if (min.value !== null && max.value !== null && min.value > max.value) {
    return fail(`Firmware: el mínimo (${format(min.value)}) no puede ser mayor que el máximo (${format(max.value)})`);
  }
  const state = text(form, "state");
  if (!(FIRMWARE_STATES as readonly string[]).includes(state)) return fail("Estado: elige funciona o por confirmar");
  const source = httpsUrl(text(form, "source_url"), "Fuente");
  if (!source.ok) return source;
  const verified = pastDate(text(form, "verified_at"), "Fecha de verificación", today);
  if (!verified.ok) return verified;
  const notes = text(form, "notes");
  if (notes.length > 1000) return fail("Notas: máximo 1000 caracteres");
  return ok({
    id,
    name,
    kind,
    repo_full_name: repo || null,
    firmware_min: min.value,
    firmware_max: max.value,
    state: state as FirmwareEntryForm["state"],
    source_url: source.value,
    verified_at: verified.value,
    notes: notes || null,
  });
}

export type FirmwareInfoForm = { latest_firmware: number; latest_source_url: string; latest_verified_at: string; stale_after_days: number };

export function parseFirmwareInfo(form: Form, today: string): Result<FirmwareInfoForm> {
  const fw = version(text(form, "latest_firmware"), "Último firmware");
  if (!fw.ok) return at(fw, "latest_firmware");
  const source = httpsUrl(text(form, "latest_source_url"), "Fuente");
  if (!source.ok) return at(source, "latest_source_url");
  const verified = pastDate(text(form, "latest_verified_at"), "Fecha de verificación", today);
  if (!verified.ok) return at(verified, "latest_verified_at");
  const days = int(form, "stale_after_days", "Días hasta considerar desfasada", 1, 3650);
  if (!days.ok) return days;
  return ok({ latest_firmware: fw.value, latest_source_url: source.value, latest_verified_at: verified.value, stale_after_days: days.value });
}

/** Dismissing a signal: entry, release URL and a reason of 1 to 300 characters. */
export function parseDismissal(form: Form): Result<{ entry_id: string; source_url: string; reason: string }> {
  const entry_id = text(form, "entry_id");
  if (!KEBAB.test(entry_id)) return fail("Entrada: identificador no válido");
  const source = httpsUrl(text(form, "source_url"), "Fuente de la señal");
  if (!source.ok) return source;
  const reason = text(form, "reason");
  if (!reason) return fail("Motivo: es obligatorio al descartar");
  if (reason.length > 300) return fail("Motivo: máximo 300 caracteres");
  return ok({ entry_id, source_url: source.value, reason });
}

/** SPEC020 / RF6: restoring a dismissed detection, identified like the dismissal (repo and release, or no range). */
export function parseDetectedRestore(form: Form): Result<{ repo_full_name: string; document_id: string | null }> {
  const repo = text(form, "repo_full_name");
  if (!REPO.test(repo)) return fail("Repositorio: con el formato propietario/nombre de GitHub");
  const doc = text(form, "document_id");
  if (doc && !UUID.test(doc)) return fail("Documento: identificador no válido");
  return ok({ repo_full_name: repo, document_id: doc || null });
}

/** SPEC017 / RF4: dismissing something detected. `document_id` is empty for a repo without range (D7). */
export function parseDetectedDismissal(form: Form): Result<{ repo_full_name: string; document_id: string | null; reason: string }> {
  const repo = text(form, "repo_full_name");
  if (!REPO.test(repo)) return fail("Repositorio: con el formato propietario/nombre de GitHub");
  const doc = text(form, "document_id");
  if (doc && !UUID.test(doc)) return fail("Documento: identificador no válido");
  const reason = text(form, "reason");
  if (!reason) return fail("Motivo: es obligatorio al descartar");
  if (reason.length > 300) return fail("Motivo: máximo 300 caracteres");
  return ok({ repo_full_name: repo, document_id: doc || null, reason });
}
