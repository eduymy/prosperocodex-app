import { youtubeVideoId } from "./alerts-layout";
import { format,InvalidFirmwareError, parse } from "./firmware";
import { groupResults, type OlderRelease } from "./search-groups";
import type { ValidityStatus } from "./status";

/** SPEC007 / RF6, RF7 — Pure logic of the search: validation, warnings, snippets and response shape. */

export const MIN_QUERY_LENGTH = 2;
export const MAX_QUERY_LENGTH = 200;
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 50;
export const SNIPPET_LENGTH = 280;
export const DEFAULT_STALE_DAYS = 180;

export type SearchParams = { q: string; fw: number | null; limit: number };

export type ParsedSearchParams = { ok: true; value: SearchParams } | { ok: false; error: string };

/** Validates `q`, `fw` and `limit` (raw strings from the URL). Messages are shown to the user. */
export function parseSearchParams(
  q: string | null | undefined,
  fw: string | null | undefined,
  limit?: string | null,
): ParsedSearchParams {
  const query = (q ?? "").trim().replace(/\s+/g, " ");
  if (query.length < MIN_QUERY_LENGTH) {
    return { ok: false, error: `La consulta debe tener al menos ${MIN_QUERY_LENGTH} caracteres.` };
  }
  if (query.length > MAX_QUERY_LENGTH) {
    return { ok: false, error: `La consulta no puede pasar de ${MAX_QUERY_LENGTH} caracteres.` };
  }

  let firmware: number | null = null;
  const fwRaw = (fw ?? "").trim();
  if (fwRaw !== "") {
    try {
      firmware = parse(fwRaw);
    } catch (error) {
      if (!(error instanceof InvalidFirmwareError)) throw error;
      return { ok: false, error: "Firmware no válido. Usa el formato 13.60." };
    }
  }

  let max = DEFAULT_LIMIT;
  const limitRaw = (limit ?? "").trim();
  if (limitRaw !== "") {
    max = /^\d+$/.test(limitRaw) ? Number(limitRaw) : Number.NaN;
    if (!Number.isInteger(max) || max < 1 || max > MAX_LIMIT) {
      return { ok: false, error: `El límite debe ser un número entero entre 1 y ${MAX_LIMIT}.` };
    }
  }
  return { ok: true, value: { q: query, fw: firmware, limit: max } };
}

/** Key of the embedding cache: lowercase with collapsed spaces. */
export const normalizeQuery = (q: string) => q.trim().toLowerCase().replace(/\s+/g, " ");

/** One row of `public.search_chunks` (numerics arrive as numbers from PostgREST). */
export type SearchRow = {
  chunk_id: string;
  document_id: string;
  content: string;
  title: string;
  source_url: string;
  source_kind: string;
  published_at: string;
  last_verified_at: string;
  firmware_min: number | null;
  firmware_max: number | null;
  firmware_source: string | null;
  status: ValidityStatus;
  firmware_match: boolean;
  score: number;
  /** SPEC008: start of the fragment inside a video (transcript chunks), else null. */
  start_seconds: number | null;
  /** SPEC015 / T1b: YouTube channel id (`UC…`) on video and transcript rows, else null. */
  channel_id?: string | null;
};

export type SearchWarning = { kind: "stale" | "other_firmware" | "degraded" | "filter"; message: string };

export type SearchResult = {
  title: string;
  snippet: string;
  source_url: string;
  source_kind: string;
  published_at: string;
  last_verified_at: string;
  firmware_min: string | null;
  firmware_max: string | null;
  firmware_source: string | null;
  status: ValidityStatus;
  firmware_match: boolean;
  score: number;
  start_seconds: number | null;
  /** SPEC008 / RF4: the video link at the fragment's second (`&t=…s`), built on the server; else null. */
  url_at: string | null;
  /** SPEC015 (additive): YouTube channel id (`UC…`) of video and transcript results, else null. */
  channel_id: string | null;
  /** SPEC015 / T6 — only on the main result of a repo's release card that groups several releases. */
  older_releases?: OlderRelease[];
};

/** SPEC015 / T6 — one card of `/buscar` (additive; `results` is still the flat list of fragments). */
export type SearchGroup = {
  key: string;
  title: string;
  source_url: string;
  source_kind: string;
  published_at: string;
  /** How many fragments the card holds. */
  fragments: number;
  older_releases?: OlderRelease[];
};

export type SearchResponse = {
  query: string;
  firmware: string | null;
  degraded: boolean;
  warnings: SearchWarning[];
  results: SearchResult[];
  /** SPEC015 */
  order: SearchOrder;
  filters: AppliedFilter[];
  groups: SearchGroup[];
};

const DAY_MS = 86_400_000;

export const ageInDays = (iso: string, now: Date) => Math.floor((now.getTime() - new Date(iso).getTime()) / DAY_MS);

const SOURCE_KIND_LABELS: Record<string, string> = {
  github: "GitHub",
  youtube: "YouTube",
  youtube_transcript: "YouTube · transcripción",
  reddit: "Reddit",
  manual: "Manual",
};

export const sourceKindLabel = (kind: string) => SOURCE_KIND_LABELS[kind] ?? kind;

/** "13.60 en adelante", "de 4.03 a 10.01", "solo 10.01", "no depende del firmware". */
export function firmwareRangeLabel(min: string | null, max: string | null): string {
  if (min === null && max === null) return "no depende del firmware";
  if (min !== null && max === null) return `${min} en adelante`;
  if (min === null) return `hasta ${max}`;
  return min === max ? `solo ${min}` : `de ${min} a ${max}`;
}

/**
 * Warnings shown above the results (rule 2): the best source is older than `staleDays`, some results
 * are for another firmware, or the search ran without the vector part.
 */
export function buildWarnings(
  rows: Pick<SearchRow, "published_at" | "firmware_match">[],
  options: { staleDays: number; degraded: boolean; now: Date },
): SearchWarning[] {
  const warnings: SearchWarning[] = [];
  if (options.degraded) {
    warnings.push({
      kind: "degraded",
      message: "Búsqueda simplificada: solo se ha buscado por palabras, así que puede faltar algún resultado relevante.",
    });
  }
  const best = rows[0];
  if (best) {
    const days = ageInDays(best.published_at, options.now);
    if (days > options.staleDays) {
      warnings.push({
        kind: "stale",
        message: `La mejor fuente tiene ${days} días (más de ${options.staleDays}): puede estar desactualizada. Comprueba la fecha antes de fiarte.`,
      });
    }
  }
  if (rows.some((r) => !r.firmware_match)) {
    warnings.push({
      kind: "other_firmware",
      message:
        "No hay fuentes para tu firmware: los resultados marcados son de otro firmware y pueden no servirte.",
    });
  }
  return warnings;
}

const terms = (q: string) =>
  [...new Set(q.toLowerCase().split(/[^\p{L}\p{N}.]+/u).filter((t) => t.length >= 2))].sort((a, b) => b.length - a.length);

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Collapses whitespace and cuts about `length` characters around the first match of the query. */
export function makeSnippet(content: string, q: string, length = SNIPPET_LENGTH): string {
  const text = content.replace(/\s+/g, " ").trim();
  if (text.length <= length) return text;
  const lower = text.toLowerCase();
  const first = terms(q)
    .map((t) => lower.indexOf(t))
    .filter((i) => i >= 0)
    .sort((a, b) => a - b)[0];
  let start = first === undefined ? 0 : Math.max(0, first - Math.floor(length / 4));
  let end = Math.min(text.length, start + length);
  start = Math.max(0, end - length);
  // Cut at word boundaries when it is cheap to do so.
  if (start > 0) {
    const space = text.indexOf(" ", start);
    if (space !== -1 && space - start < 20) start = space + 1;
  }
  if (end < text.length) {
    const space = text.lastIndexOf(" ", end);
    if (space > start + length / 2) end = space;
  }
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}

/** Splits a snippet into parts, flagging the ones that match a query term (for `<mark>`). */
export function highlightParts(snippet: string, q: string): { text: string; match: boolean }[] {
  const list = terms(q);
  if (list.length === 0) return [{ text: snippet, match: false }];
  const pattern = new RegExp(`(${list.map(escapeRegExp).join("|")})`, "giu");
  return snippet
    .split(pattern)
    .filter((text) => text !== "")
    .map((text) => ({ text, match: list.includes(text.toLowerCase()) }));
}

/**
 * SPEC008 / RF4 — `https://www.youtube.com/watch?v=<id>&t=<s>s` for a valid YouTube video URL and a
 * non-null, non-negative `start_seconds`; null otherwise. Always rebuilt from the id, so any previous
 * `t` (or any other parameter) is dropped.
 */
export function videoUrlAt(sourceUrl: string, startSeconds: number | null | undefined): string | null {
  if (startSeconds === null || startSeconds === undefined) return null;
  if (!Number.isFinite(startSeconds) || startSeconds < 0) return null;
  const id = youtubeVideoId(sourceUrl);
  return id === null ? null : `https://www.youtube.com/watch?v=${id}&t=${Math.floor(startSeconds)}s`;
}

/** "12:34", or "1:02:03" past one hour. */
export function formatTimestamp(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

const fwText =(v: number | null) => (v === null ? null : format(Number(v)));

/**
 * Contract of `GET /api/search` (200). SPEC015 / CA5: `results` stays the flat list of fragments (same
 * fields and meaning, only ordered by `order`); the new fields are `order`, `filters` (applied chips),
 * `groups` (the cards `/buscar` shows) and, on the main result of a repo's release card, `older_releases`.
 */
export function buildSearchResponse(input: {
  params: SearchParams;
  rows: SearchRow[];
  degraded: boolean;
  staleDays: number;
  now: Date;
  order?: SearchOrder;
  applied?: AppliedFilter[];
  /** Messages for ignored filter values (from `parseSearchFilters`). */
  filterWarnings?: string[];
}): SearchResponse {
  const { params, rows, degraded, staleDays, now } = input;
  const order = input.order ?? "relevancia";
  const results: SearchResult[] = rows.map((r) => ({
    title: r.title,
    snippet: makeSnippet(r.content, params.q),
    source_url: r.source_url,
    source_kind: r.source_kind,
    published_at: r.published_at,
    last_verified_at: r.last_verified_at,
    firmware_min: fwText(r.firmware_min),
    firmware_max: fwText(r.firmware_max),
    firmware_source: r.firmware_source,
    status: r.status,
    firmware_match: r.firmware_match,
    score: r.score,
    start_seconds: r.start_seconds ?? null,
    url_at: videoUrlAt(r.source_url, r.start_seconds ?? null),
    channel_id: r.channel_id ?? null,
  }));
  const grouped = groupResults(results, { order });
  const olderByBest = new Map<SearchResult, OlderRelease[]>();
  for (const g of grouped) if (g.older_releases) olderByBest.set(g.best, g.older_releases);
  return {
    query: params.q,
    firmware: fwText(params.fw),
    degraded,
    warnings: [
      ...buildWarnings(rows, { staleDays, degraded, now }),
      ...(input.filterWarnings ?? []).map((message) => ({ kind: "filter" as const, message })),
    ],
    order,
    filters: input.applied ?? [],
    results: results.map((r) => (olderByBest.has(r) ? { ...r, older_releases: olderByBest.get(r) } : r)),
    groups: grouped.map((g) => ({
      key: g.key,
      title: g.best.title,
      source_url: g.best.source_url,
      source_kind: g.best.source_kind,
      published_at: g.best.published_at,
      fragments: g.fragments.length,
      ...(g.older_releases ? { older_releases: g.older_releases } : {}),
    })),
  };
}

/* ------------------------------------------------------------------------------------------------
 * SPEC015 / T2 — order and filters of the search (`orden`, `fuente`, `desde`, `estado`, `repo`, `canal`).
 * Pure: an unknown or malformed value is ignored and reported in `warnings`; nothing here throws.
 * ---------------------------------------------------------------------------------------------- */

export const SEARCH_ORDERS = ["relevancia", "fecha"] as const;
export type SearchOrder = (typeof SEARCH_ORDERS)[number];

/** Exactly the values `search_chunks_filtered(source_kinds)` understands. */
export const SEARCH_SOURCES = ["readme", "release", "video", "transcripcion", "manual"] as const;
export type SearchSource = (typeof SEARCH_SOURCES)[number];

export const SEARCH_SINCE = ["semana", "mes", "año"] as const;
export type SearchSince = (typeof SEARCH_SINCE)[number];

export type SearchStatus = "active" | "warning";
export const DEFAULT_SEARCH_STATUSES: readonly SearchStatus[] = ["active", "warning"];

const SOURCE_LABELS: Record<SearchSource, string> = {
  readme: "README",
  release: "Release",
  video: "Vídeo",
  transcripcion: "Transcripción",
  manual: "Manual",
};
const SINCE_LABELS: Record<SearchSince, string> = {
  semana: "Última semana",
  mes: "Último mes",
  año: "Último año",
};

/** Raw value of a query parameter: one string, repeated values, or absent. */
export type RawParam = string | string[] | null | undefined;
export type RawSearchFilters = {
  orden?: RawParam;
  fuente?: RawParam;
  desde?: RawParam;
  estado?: RawParam;
  repo?: RawParam;
  canal?: RawParam;
};

export type SearchFilters = {
  order: SearchOrder;
  sources: SearchSource[];
  since: SearchSince | null;
  /** ISO timestamp (`now` minus a week, a month or a year), or null. */
  publishedAfter: string | null;
  /** Never contains `deprecated`. */
  statuses: SearchStatus[];
  repo: string | null;
  channel: string | null;
};

export type AppliedFilterType = "fuente" | "desde" | "estado" | "repo" | "canal";
/** One chip. `fuente` yields one entry per selected source, so each one can be removed on its own. */
export type AppliedFilter = { type: AppliedFilterType; value: string; label: string };

export type ParsedSearchFilters = {
  filters: SearchFilters;
  applied: AppliedFilter[];
  /** Readable Spanish messages for ignored values. */
  warnings: string[];
};

const REPO_RE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const CHANNEL_RE = /^UC[A-Za-z0-9_-]{22}$/;

/** Every non-empty trimmed value; repeated parameters are kept in order. */
function values(raw: RawParam): string[] {
  const list = raw === null || raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
  return list.map((v) => v.trim()).filter((v) => v !== "");
}

const first = (raw: RawParam) => values(raw)[0] ?? null;

/** Reads the six parameters from a `URLSearchParams` (keeps repeated `fuente`). */
export function rawFiltersFromSearchParams(sp: URLSearchParams): RawSearchFilters {
  return {
    orden: sp.getAll("orden"),
    fuente: sp.getAll("fuente"),
    desde: sp.getAll("desde"),
    estado: sp.getAll("estado"),
    repo: sp.getAll("repo"),
    canal: sp.getAll("canal"),
  };
}

function sinceDate(since: SearchSince, now: Date): Date {
  const d = new Date(now.getTime());
  if (since === "semana") d.setUTCDate(d.getUTCDate() - 7);
  else if (since === "mes") d.setUTCMonth(d.getUTCMonth() - 1);
  else d.setUTCFullYear(d.getUTCFullYear() - 1);
  return d;
}

/**
 * Parses and validates the order and filters.
 * - `orden`: `relevancia` (default) | `fecha`.
 * - `fuente`: repeated (`?fuente=a&fuente=b`) and/or comma-separated (`?fuente=a,b`); case-insensitive.
 * - `desde`: `semana` | `mes` | `año` (also `ano`).
 * - `estado`: absent = `active` + `warning`; `activo` = only `active`.
 * - `repo`: `owner/repo`; `canal`: YouTube channel id `UC` + 22 characters.
 */
export function parseSearchFilters(raw: RawSearchFilters, now: Date): ParsedSearchFilters {
  const warnings: string[] = [];
  const applied: AppliedFilter[] = [];

  let order: SearchOrder = "relevancia";
  const ordenRaw = first(raw.orden);
  if (ordenRaw !== null) {
    const v = ordenRaw.toLowerCase();
    if ((SEARCH_ORDERS as readonly string[]).includes(v)) order = v as SearchOrder;
    else warnings.push(`Orden «${ordenRaw}» no reconocido: se ordena por relevancia.`);
  }

  const picked = new Set<SearchSource>();
  for (const item of values(raw.fuente).flatMap((v) => v.split(","))) {
    const v = item.trim().toLowerCase();
    if (v === "") continue;
    if ((SEARCH_SOURCES as readonly string[]).includes(v)) picked.add(v as SearchSource);
    else warnings.push(`Tipo de fuente «${item.trim()}» no reconocido: se ha ignorado.`);
  }
  const sources = SEARCH_SOURCES.filter((s) => picked.has(s));
  for (const s of sources) applied.push({ type: "fuente", value: s, label: `Fuente: ${SOURCE_LABELS[s]}` });

  let since: SearchSince | null = null;
  const desdeRaw = first(raw.desde);
  if (desdeRaw !== null) {
    const v = desdeRaw.toLowerCase() === "ano" ? "año" : desdeRaw.toLowerCase();
    if ((SEARCH_SINCE as readonly string[]).includes(v)) {
      since = v as SearchSince;
      applied.push({ type: "desde", value: since, label: SINCE_LABELS[since] });
    } else warnings.push(`Fecha «${desdeRaw}» no reconocida: se ha ignorado (usa semana, mes o año).`);
  }

  let statuses: SearchStatus[] = [...DEFAULT_SEARCH_STATUSES];
  const estadoRaw = first(raw.estado);
  if (estadoRaw !== null) {
    if (estadoRaw.toLowerCase() === "activo") {
      statuses = ["active"];
      applied.push({ type: "estado", value: "activo", label: "Solo vigentes (sin alertas)" });
    } else warnings.push(`Estado «${estadoRaw}» no reconocido: se ha ignorado.`);
  }

  let repo: string | null = null;
  const repoRaw = first(raw.repo);
  if (repoRaw !== null) {
    const [owner, name] = repoRaw.split("/");
    if (REPO_RE.test(repoRaw) && owner !== "." && owner !== ".." && name !== "." && name !== "..") {
      repo = repoRaw;
      applied.push({ type: "repo", value: repo, label: `Repositorio: ${repo}` });
    } else warnings.push(`Repositorio «${repoRaw}» no válido: usa el formato propietario/repositorio.`);
  }

  let channel: string | null = null;
  const canalRaw = first(raw.canal);
  if (canalRaw !== null) {
    if (CHANNEL_RE.test(canalRaw)) {
      channel = canalRaw;
      applied.push({ type: "canal", value: channel, label: `Canal: ${channel}` });
    } else warnings.push(`Canal «${canalRaw}» no válido: debe ser un identificador de canal de YouTube (UC…).`);
  }

  return {
    filters: {
      order,
      sources,
      since,
      publishedAfter: since === null ? null : sinceDate(since, now).toISOString(),
      statuses,
      repo,
      channel,
    },
    applied,
    warnings,
  };
}

/** Arguments of `public.search_chunks_filtered` (same names as the SQL parameters; null = no filter). */
export type FilteredSearchArgs = {
  query_text: string;
  query_embedding: number[] | string | null;
  firmware: number | null;
  result_limit: number;
  source_kinds: SearchSource[] | null;
  published_after: string | null;
  statuses: SearchStatus[];
  repo: string | null;
  channel: string | null;
};

export function buildFilteredSearchArgs(
  params: SearchParams,
  filters: SearchFilters,
  embedding: number[] | string | null,
): FilteredSearchArgs {
  return {
    query_text: params.q,
    query_embedding: embedding,
    firmware: params.fw,
    result_limit: params.limit,
    source_kinds: filters.sources.length > 0 ? filters.sources : null,
    published_after: filters.publishedAfter,
    statuses: filters.statuses,
    repo: filters.repo,
    channel: filters.channel,
  };
}

/**
 * SPEC015 / D1 — Orders the already retrieved candidates. `relevancia` keeps the order of the RPC;
 * `fecha` sorts the same candidates by `published_at` descending, with a stable tie-break (higher
 * score first, then the original position). Never mutates its input.
 */
export function sortResults<T extends { published_at: string; score: number }>(results: readonly T[], order: SearchOrder): T[] {
  if (order !== "fecha") return [...results];
  const time = (iso: string) => {
    const t = new Date(iso).getTime();
    return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
  };
  return results
    .map((item, index) => ({ item, index }))
    .sort((a, b) => time(b.item.published_at) - time(a.item.published_at) || b.item.score - a.item.score || a.index - b.index)
    .map(({ item }) => item);
}

/** Parsed filters when nothing was asked for (current behaviour of `/buscar` and `/api/search`). */
export const noSearchFilters = (now: Date): ParsedSearchFilters => parseSearchFilters({}, now);

/**
 * `publishedAfter` carries milliseconds and would make every call a different cache key: round it
 * down to the hour (a window up to 1 h longer is harmless for week/month/year ranges).
 */
export function coarsenFilters(parsed: ParsedSearchFilters): ParsedSearchFilters {
  const { publishedAfter } = parsed.filters;
  if (publishedAfter === null) return parsed;
  const d = new Date(publishedAfter);
  d.setUTCMinutes(0, 0, 0);
  return { ...parsed, filters: { ...parsed.filters, publishedAfter: d.toISOString() } };
}
