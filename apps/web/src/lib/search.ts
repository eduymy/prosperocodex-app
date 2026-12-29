import { youtubeVideoId } from "./alerts-layout";
import { nameChannelFilters, type ChannelNames } from "./channel-names";
import { format,InvalidFirmwareError, parse } from "./firmware";
import { detectFirmware, searchText, type FirmwareDetection } from "./firmware-detection";
import { readFirmwareInput } from "./firmware-input";
import { groupResults, type OlderRelease } from "./search-groups";
import { cleanMarkup } from "./snippet-text";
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
  // Control characters too: PostgreSQL rejects a null one.
  const query = (q ?? "").replace(/[\s\p{Cc}]+/gu, " ").trim();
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
      firmware = parse(readFirmwareInput(fwRaw));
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

/** One row of `public.search_sources` (numerics arrive as numbers from PostgREST). */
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
  /** SPEC009: the text really searched when a mistyped name was corrected, else null. */
  corrected_query?: string | null;
};

export type SearchWarning = { kind: "stale" | "other_firmware" | "filter"; message: string };

export type SearchResult = {
  title: string;
  /** Plain text: Markdown and HTML are stripped (SPEC009); empty when the fragment has no text. */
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
  /** SPEC009 / RF10 (additive): name of that channel, or null if unknown. */
  channel_name: string | null;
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
  /** SPEC009 / RF5: firmware written in the question, never applied here; `none` when `fw` was sent. */
  detected_firmware: FirmwareDetection;
  /** Always false since SPEC009 (no provider to fail); kept for the contract. */
  degraded: boolean;
  /** SPEC009 (additive): what was searched instead of `query`, or null. */
  corrected_query: string | null;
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
 * Warnings shown above the results (rule 2): the best source is older than `staleDays`, or some
 * results are for another firmware.
 */
export function buildWarnings(
  rows: Pick<SearchRow, "published_at" | "firmware_match">[],
  options: { staleDays: number; now: Date },
): SearchWarning[] {
  const warnings: SearchWarning[] = [];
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

/**
 * Words that neither highlight nor decide where a snippet is cut. Same list as `stopwords` in
 * `public.search_concepts` (supabase/migrations/20261229000300_search_sources.sql), without accents.
 */
const STOPWORDS = new Set(
  (
    "a al algo como con cual cuales cuando de del desde donde el ella en entre era es esa ese eso esta " +
    "este esto estan hace hacer hago hacemos hay la las le les lo los mas me mi mis muy necesito necesita " +
    "no o para pero por porque puede puedo pueden puedes que quien quiero quisiera se ser si sin sirve " +
    "sobre son su sus tambien te tengo tiene tu un una uno unos unas usar uso y ya yo " +
    "about an and any are as at be been but by can could do does for from get has have how i if in into " +
    "is it its my need needs of on or should so that the their them there these this to us use using " +
    "want was we what when where which who why will with would you your " +
    "diferencia diferencias difference differences entre between vs versus"
  ).split(" "),
);

/** Lowercase without accents, one character for each one of the input so positions still match. */
const fold = (s: string) =>
  s.replace(/[\s\S]/g, (c) => {
    const plain = c.normalize("NFD")[0].toLowerCase();
    return plain.length === 1 ? plain : c;
  });

const terms = (q: string) =>
  [...new Set(fold(searchText(q).normalize("NFC")).split(/[^\p{L}\p{N}.]+/u).map((t) => t.replace(/^\.+|\.+$/g, "")))]
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t))
    .sort((a, b) => b.length - a.length);

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A term matches at the start of a word ("jailbreak" in "Jailbreaks"), never inside one; a short one
 * only as a whole word, and a version neither inside a longer number nor missing its "v".
 */
function termPattern(list: string[]): RegExp {
  const each = list.map((t) => {
    const end = /\p{N}$/u.test(t) ? "(?!\\p{N})" : t.length < 3 ? "(?![\\p{L}\\p{N}])" : "";
    const start = /^\p{N}/u.test(t)
      ? "(?:(?<![\\p{L}\\p{N}]|\\p{N}\\.)|(?<=(?<![\\p{L}\\p{N}])v))"
      : "(?<![\\p{L}\\p{N}])";
    return `${start}${escapeRegExp(t)}${end}`;
  });
  return new RegExp(each.join("|"), "gu");
}

/**
 * Plain text of the fragment (no Markdown or HTML), cut to about `length` characters around the first
 * match of the query. Cleaned before cutting.
 */
export function makeSnippet(content: string, q: string, length = SNIPPET_LENGTH): string {
  const text = cleanMarkup(content);
  if (text.length <= length) return text;
  const list = terms(q);
  const found = list.length === 0 ? -1 : fold(text).search(termPattern(list));
  let start = found < 0 ? 0 : Math.max(0, found - Math.floor(length / 4));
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
  const parts: { text: string; match: boolean }[] = [];
  let done = 0;
  for (const m of fold(snippet).matchAll(termPattern(list))) {
    if (m.index > done) parts.push({ text: snippet.slice(done, m.index), match: false });
    done = m.index + m[0].length;
    parts.push({ text: snippet.slice(m.index, done), match: true });
  }
  if (done < snippet.length) parts.push({ text: snippet.slice(done), match: false });
  return parts;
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
  staleDays: number;
  now: Date;
  order?: SearchOrder;
  applied?: AppliedFilter[];
  /** Messages for ignored filter values (from `parseSearchFilters`). */
  filterWarnings?: string[];
  /** Last published firmware, for the detection (SPEC009); null or absent = unknown. */
  latestFirmware?: number | null;
  /** Text really searched (SPEC009): the rows carry it too, but there may be none. */
  corrected?: string | null;
  /** SPEC009 / RF10: names of the video channels; absent = unknown. */
  channelNames?: ChannelNames;
}): SearchResponse {
  const { params, rows, staleDays, now } = input;
  const corrected = input.corrected ?? rows[0]?.corrected_query ?? null;
  const order = input.order ?? "relevancia";
  const channelNames = input.channelNames ?? {};
  const results: SearchResult[] = rows.map((r) => ({
    title: r.title,
    snippet: makeSnippet(r.content, corrected ?? params.q),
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
    channel_name: (r.channel_id && channelNames[r.channel_id]) || null,
  }));
  const grouped = groupResults(results, { order });
  const olderByBest = new Map<SearchResult, OlderRelease[]>();
  for (const g of grouped) if (g.older_releases) olderByBest.set(g.best, g.older_releases);
  return {
    query: params.q,
    firmware: fwText(params.fw),
    detected_firmware: params.fw === null ? detectFirmware(params.q, input.latestFirmware ?? null) : { action: "none" },
    degraded: false,
    corrected_query: corrected,
    warnings: [
      ...buildWarnings(rows, { staleDays, now }),
      ...(input.filterWarnings ?? []).map((message) => ({ kind: "filter" as const, message })),
    ],
    order,
    filters: nameChannelFilters(input.applied ?? [], channelNames),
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

/** Exactly the values `search_sources(source_kinds)` understands. */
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
      applied.push({ type: "estado", value: "activo", label: "Sin versiones de prueba" });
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

/** Arguments of `public.search_sources` (same names as the SQL parameters; null = no filter). */
export type FilteredSearchArgs = {
  query_text: string;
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
): FilteredSearchArgs {
  return {
    query_text: searchText(params.q),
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
