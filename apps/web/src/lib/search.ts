import { youtubeVideoId } from "./alerts-layout";
import { format,InvalidFirmwareError, parse } from "./firmware";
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
};

export type SearchWarning = { kind: "stale" | "other_firmware" | "degraded"; message: string };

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
};

export type SearchResponse = {
  query: string;
  firmware: string | null;
  degraded: boolean;
  warnings: SearchWarning[];
  results: SearchResult[];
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

/** Contract of `GET /api/search` (200). */
export function buildSearchResponse(input: {
  params: SearchParams;
  rows: SearchRow[];
  degraded: boolean;
  staleDays: number;
  now: Date;
}): SearchResponse {
  const { params, rows, degraded, staleDays, now } = input;
  return {
    query: params.q,
    firmware: fwText(params.fw),
    degraded,
    warnings: buildWarnings(rows, { staleDays, degraded, now }),
    results: rows.map((r) => ({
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
    })),
  };
}
