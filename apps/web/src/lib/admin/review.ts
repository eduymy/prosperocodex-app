/**
 * SPEC020 / RF3 — Pure logic of the one-at-a-time review screen `/admin/revisar/<cola>`: order, current
 * item, skipping, links and the contract of the actions. The whole state travels in the URL:
 *
 *   ?pos=N      index of the item shown = items skipped so far
 *   &item=KEY   item requested (skip links and failed actions); if it is gone, the page says so
 *   &hechos=N   decisions taken in this pass (only for the final summary)
 *   &desde=N    position where the pass started, when an item was opened directly: nothing before it was skipped
 *   &ok= &error=             result of the last action
 *   &deshacer=KIND &u_…=     identifiers to undo it (validated, never shown)
 *   &corregir=ENTRY_ID       matrix entry to correct when the action cannot be undone
 */

export const QUEUE_SLUGS = ["candidatos", "detectado", "senales", "sin-rango", "desfasadas"] as const;
export type QueueSlug = (typeof QUEUE_SLUGS)[number];
export const isQueueSlug = (value: string): value is QueueSlug => (QUEUE_SLUGS as readonly string[]).includes(value);

/**
 * SPEC029 — The list of what does not reach the latest firmware: a bulk list with its own route, not
 * a one-at-a-time queue, though "Editar" comes back to it like to any queue.
 */
export const UNSUPPORTED_SLUG = "sin-soporte";
/** Screens of `/admin/revisar` that a form of the panel may come back to. */
export type ReturnSlug = QueueSlug | typeof UNSUPPORTED_SLUG;
export const isReturnSlug = (value: string): value is ReturnSlug => value === UNSUPPORTED_SLUG || isQueueSlug(value);

const PREFIX = "/admin/revisar/";
export const queuePath = (slug: ReturnSlug) => `${PREFIX}${slug}`;

/** `/admin/revisar/<unknown>`: the proxy answers it with a real 404 before the page streams. */
export function isUnknownReviewPath(pathname: string): boolean {
  if (!pathname.startsWith(PREFIX)) return false;
  const raw = pathname.slice(PREFIX.length).replace(/\/$/, "");
  if (raw === "") return false;
  try {
    return !isReturnSlug(decodeURIComponent(raw));
  } catch {
    return true; // malformed percent-encoding
  }
}

// ---- undo ------------------------------------------------------------------------------------

export type Undo =
  /** Approved or ignored candidate: `admin_reopen_candidate`. */
  | { kind: "candidate"; id: string }
  /** Confirmed detected item: delete the matrix entry just created; `repo` is the queue item to show again. */
  | { kind: "detected-entry"; entryId: string; repo: string }
  /** Dismissed detected or unranged repo (`documentId: null` = without range). */
  | { kind: "detected-dismissal"; repo: string; documentId: string | null }
  | { kind: "signal-dismissal"; entryId: string; sourceUrl: string };
export type UndoKind = Undo["kind"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTRY_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
const SOURCE_URL = /^https?:\/\/[^\s"'<>\\]{1,1000}$/;

const match = (value: string | null, pattern: RegExp, max = 1100) => (value !== null && value.length <= max && pattern.test(value) ? value : null);
const entryIdOf = (value: string | null) => match(value, ENTRY_ID, 60);

/**
 * Reads the undo identifiers from the URL or from the posted form (same field names). Anything that is
 * not a well-formed identifier gives `null`: undo actions must call this before touching the database.
 */
export function parseUndo(get: (name: string) => string | null): Undo | null {
  switch (get("deshacer")) {
    case "candidate": {
      const id = match(get("u_id"), UUID);
      return id ? { kind: "candidate", id } : null;
    }
    case "detected-entry": {
      const entryId = entryIdOf(get("u_id"));
      const repo = match(get("u_repo"), REPO);
      return entryId && repo ? { kind: "detected-entry", entryId, repo } : null;
    }
    case "detected-dismissal": {
      const repo = match(get("u_repo"), REPO);
      const doc = get("u_doc") || null;
      return repo && (doc === null || match(doc, UUID)) ? { kind: "detected-dismissal", repo, documentId: doc } : null;
    }
    case "signal-dismissal": {
      const entryId = entryIdOf(get("u_id"));
      const sourceUrl = match(get("u_url"), SOURCE_URL);
      return entryId && sourceUrl ? { kind: "signal-dismissal", entryId, sourceUrl } : null;
    }
    default:
      return null;
  }
}

/** Parses the undo of a posted form (`FormData`). */
export const parseUndoForm = (form: { get(name: string): unknown }): Undo | null =>
  parseUndo((name) => {
    const value = form.get(name);
    return typeof value === "string" ? value : null;
  });

/** Name/value pairs of an undo: query params of the notice and hidden fields of the "Deshacer" form. */
export function undoFields(undo: Undo): [string, string][] {
  const head: [string, string] = ["deshacer", undo.kind];
  switch (undo.kind) {
    case "candidate":
      return [head, ["u_id", undo.id]];
    case "detected-entry":
      return [head, ["u_id", undo.entryId], ["u_repo", undo.repo]];
    case "detected-dismissal":
      return [head, ["u_repo", undo.repo], ...(undo.documentId ? [["u_doc", undo.documentId] as [string, string]] : [])];
    case "signal-dismissal":
      return [head, ["u_id", undo.entryId], ["u_url", undo.sourceUrl]];
  }
}

/** Stable key of a signal in its queue (its primary key: entry and source). */
export const signalKey = (entryId: string, sourceUrl: string) => `${entryId}|${sourceUrl}`;

/** How long after a decision "Deshacer" may still revert it. */
export const UNDO_WINDOW_MS = 60 * 60 * 1000;

/**
 * The undo identifiers come from the URL (a crafted link could name anything), so the undo actions only
 * revert what this user decided recently; older decisions are changed in Repos or Descartes.
 */
export function isOwnRecentDecision(decision: { by: string | null; at: string | null }, context: { userId: string; now: number }): boolean {
  if (!decision.by || !decision.at || decision.by !== context.userId) return false;
  return context.now - Date.parse(decision.at) <= UNDO_WINDOW_MS;
}

// ---- errors of a field (WCAG 3.3.1) -----------------------------------------------------------

// Order matters: "Firmware mínimo" before "Firmware:", "Otro motivo" before "Motivo".
const ERROR_FIELDS: [prefix: string, field: string][] = [
  ["Otro motivo", "reason_other"],
  ["Motivo:", "reason"],
  ["Identificador", "id"],
  ["Nombre", "name"],
  ["Tipo", "kind"],
  ["Repositorio", "repo_full_name"],
  ["Firmware máximo", "firmware_max"],
  ["Firmware", "firmware_min"],
  ["Estado", "state"],
  ["Fuente", "source_url"],
  ["Fecha de verificación", "verified_at"],
  ["Notas", "notes"],
];

/** The control of a queue form that an error is about: its messages start with the name of the field. */
export const queueErrorField = (error: string): string | undefined => ERROR_FIELDS.find(([prefix]) => error.startsWith(prefix))?.[1];

// ---- URL state -------------------------------------------------------------------------------

export type ReviewParams = {
  pos: number;
  item: string | null;
  done: number;
  from: number;
  ok: string | null;
  error: string | null;
  undo: Undo | null;
  fixEntry: string | null;
  /** The URL is not the bare queue (the menu or the inbox): move focus to the item's title. */
  moveFocus: boolean;
};

const first = (v: string | string[] | undefined): string | null => (Array.isArray(v) ? v[0] : v) ?? null;
const count = (v: string | null) => (v !== null && /^\d{1,5}$/.test(v) ? Number(v) : 0);
const itemKey = (v: string | null) => (v && v.length <= 1200 && !/[\u0000-\u001f]/.test(v) ? v : null);

export function parseReviewParams(raw: Record<string, string | string[] | undefined>): ReviewParams {
  const get = (name: string) => first(raw[name]);
  const ok = get("ok")?.slice(0, 300) || null;
  const error = get("error")?.slice(0, 300) || null;
  return {
    pos: count(get("pos")),
    item: itemKey(get("item")),
    done: count(get("hechos")),
    from: count(get("desde")),
    ok,
    error,
    undo: ok ? parseUndo(get) : null,
    fixEntry: ok ? entryIdOf(get("corregir")) : null,
    moveFocus: ["pos", "item", "ok", "error"].some((name) => raw[name] !== undefined),
  };
}

export type ReviewView = {
  /** Item to show, or null when the pass is over (summary). */
  index: number | null;
  /** The item asked for in the URL is no longer pending. */
  missing: boolean;
  /** Pending items, the skipped ones included. */
  remaining: number;
  /** Pending items left behind. */
  skipped: number;
  /** Where the pass started: it goes on in the links and forms of the screen. */
  from: number;
};

export function reviewView(keys: readonly string[], params: { pos: number; item: string | null; from?: number }): ReviewView {
  const found = params.item === null ? -1 : keys.indexOf(params.item);
  const index = found >= 0 ? found : params.pos < keys.length ? params.pos : null;
  // An item asked for with nothing behind in the pass ("Revisar") was not reached by skipping the ones before it.
  const from = params.pos === 0 && !params.from && found > 0 ? found : (params.from ?? 0);
  const skipped = Math.max(0, (index ?? keys.length) - from);
  return { index, missing: params.item !== null && found < 0, remaining: keys.length, skipped, from };
}

type Position = { pos: number; item?: string | null; done?: number; from?: number };

function query(position: Position, extra: [string, string][] = []): string {
  const params = new URLSearchParams({ pos: String(position.pos) });
  if (position.item) params.set("item", position.item);
  if (position.done) params.set("hechos", String(position.done));
  if (position.from) params.set("desde", String(position.from));
  for (const [name, value] of extra) params.set(name, value);
  return params.toString();
}

/** URL of a position in a queue. */
export const reviewHref = (slug: QueueSlug, position: Position) => `${queuePath(slug)}?${query(position)}`;

/** "Saltar": the following item, which stays in the URL so a later visit can tell if it was resolved. */
export const skipHref = (slug: QueueSlug, keys: readonly string[], index: number, done: number, from = 0) =>
  reviewHref(slug, { pos: index + 1, item: keys[index + 1] ?? null, done, from });

// ---- contract of the actions -----------------------------------------------------------------

/** Only `pos`, `item`, `hechos` and `desde` are taken from the posted `return_to`; the path is always the queue's. */
function position(returnTo: string): Required<Position> {
  let search = new URLSearchParams();
  try {
    search = new URL(returnTo, "http://local").searchParams;
  } catch {
    // keep the start of the queue
  }
  return { pos: count(search.get("pos")), item: itemKey(search.get("item")), done: count(search.get("hechos")), from: count(search.get("desde")) };
}

/** Where a successful decision goes: same position (now the next item), with the notice and its undo. */
export function reviewDoneUrl(slug: ReturnSlug, returnTo: string, result: { ok: string; undo?: Undo; fixEntry?: string }): string {
  const { pos, done, from } = position(returnTo);
  const extra: [string, string][] = [["ok", result.ok], ...(result.undo ? undoFields(result.undo) : [])];
  if (result.fixEntry) extra.push(["corregir", result.fixEntry]);
  return `${queuePath(slug)}?${query({ pos, done: done + 1, from }, extra)}`;
}

/** Where a failed action goes: the same item, with the error (if it is gone, the page also says so). */
export function reviewErrorUrl(slug: ReturnSlug, returnTo: string, error: string): string {
  return `${queuePath(slug)}?${query(position(returnTo), [["error", error]])}`;
}

/** Where "Deshacer" goes: back to the restored item. */
export function reviewUndoneUrl(slug: ReturnSlug, returnTo: string, result: { ok: string; item: string }): string {
  const { pos, done, from } = position(returnTo);
  return `${queuePath(slug)}?${query({ pos, item: result.item, done: Math.max(0, done - 1), from }, [["ok", result.ok]])}`;
}

// ---- queues ----------------------------------------------------------------------------------

/** The next queue with pending items, in menu order and starting after the current one. */
export function nextQueue(current: QueueSlug, counts: Partial<Record<QueueSlug, number | null>>): QueueSlug | null {
  const start = QUEUE_SLUGS.indexOf(current);
  for (let i = 1; i < QUEUE_SLUGS.length; i++) {
    const slug = QUEUE_SLUGS[(start + i) % QUEUE_SLUGS.length];
    if ((counts[slug] ?? 0) > 0) return slug;
  }
  return null;
}

/** Detected and unranged repos: in the order of the categories; the newest source first. */
export function sortDetected<T extends { kind: string; kind_order: number; published_at: string | null; repo_full_name: string }>(rows: readonly T[]): T[] {
  return [...rows].sort(
    (a, b) =>
      a.kind_order - b.kind_order ||
      a.kind.localeCompare(b.kind) ||
      (b.published_at ?? "").localeCompare(a.published_at ?? "") ||
      a.repo_full_name.localeCompare(b.repo_full_name),
  );
}

/** All the rows of a query, past the 1000-row cap of PostgREST. Throws on a database error. */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
  size = 1000,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < size) return rows;
  }
}
