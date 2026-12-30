/**
 * SPEC031 / RF2 — Pure logic of a row action that stays on the page: what the action answered and which row
 * says it once the list has been drawn again.
 */
import { neighbour, type Place } from "./saved-rows";

/** Sent to `window` when a row is saved, so that what was said about an earlier one goes away. */
export const ROW_ACTION_EVENT = "row-action";

export type RowAnswer = { ok: string } | { error: string };

/**
 * The actions of the panel end redirecting with `?ok=` or `?error=`: this reads it from the redirect they throw.
 * `null` for anything else, as the redirect to the login: that one has to be followed.
 */
export function rowAnswer(thrown: unknown): RowAnswer | null {
  const digest = String((thrown as { digest?: unknown } | null)?.digest ?? "");
  if (!digest.startsWith("NEXT_REDIRECT;")) return null;
  // `NEXT_REDIRECT;<type>;<url>;<status>;`, as `redirect()` builds it.
  const params = new URL(digest.split(";").slice(2, -2).join(";"), "http://local").searchParams;
  const error = params.get("error");
  const ok = params.get("ok");
  return error !== null ? { error } : ok !== null ? { ok } : null;
}

const ERROR_FIELDS: [prefix: string, field: string][] = [
  ["Categoría", "category"],
  ["Motivo", "reason_choice"],
  ["Otro motivo", "reason_other"],
];

/** Name of the form field an error is about, to take the focus to it. */
export const errorField = (error: string): string | undefined => ERROR_FIELDS.find(([prefix]) => error.startsWith(`${prefix}:`))?.[1];

export type NoteHolder = { row: string; at: "start" | "end" };

/**
 * The row itself while it is listed. Once gone, the one that took its place says it at its start, or else the
 * one before it at its end. `null` when the list has no other row.
 */
export function noteHolder(present: readonly string[], place: Place): NoteHolder | null {
  if (present.includes(place.id)) return { row: place.id, at: "end" };
  const row = neighbour([{ key: "", label: "", rows: present.map((id) => ({ id })) }], place);
  return row === null ? null : { row, at: place.idsAfter.includes(row) ? "start" : "end" };
}

/**
 * A new action takes away what was said about earlier ones, but never a failure: it may not have been read yet.
 * `row`: the one acted on again (or about to be corrected), whose note goes whatever it says.
 */
export const keptNotes = <T extends { row: string; outcome: object }>(notes: readonly T[], row?: string): T[] =>
  row === undefined ? notes.filter((n) => !("ok" in n.outcome)) : notes.filter((n) => n.row !== row);

/**
 * The row that has to stay where it was on screen when a list is drawn again: one of those just acted on, or
 * else the first one in sight that is still there. `null` when none of the list is in sight.
 */
export function anchorRow(
  before: readonly { id: string; top: number; bottom: number }[],
  present: ReadonlySet<string>,
  height: number,
  acted: ReadonlySet<string>,
): string | null {
  const seen = before.filter((r) => r.bottom > 0 && r.top < height && present.has(r.id));
  return (seen.find((r) => acted.has(r.id)) ?? seen[0])?.id ?? null;
}

/** The pages whose URL keeps the outcome of an earlier visit while their rows are acted on in place. */
const IN_PLACE = ["/admin/firmware", "/admin/repos", "/admin/ajustes/alertas", "/admin/ajustes/fuentes"];

/**
 * SPEC031 — The URL without what an action just made old, or `null` to leave it alone. The `?ok=` and
 * `?error=` of an earlier visit go; filters, search, page and `?lote=` stay. The form above the matrix
 * (`?editar=`, `?nuevo=`, `?cola=`) goes only if it is about the entry acted on: any other one may be half
 * written, and keeps its params, the error of a rejected save among them.
 */
export function cleanedUrl(pathname: string, search: string, acted: string): string | null {
  if (!IN_PLACE.includes(pathname)) return null;
  const params = new URLSearchParams(search);
  const form = pathname === "/admin/firmware" && ["editar", "nuevo", "cola"].some((name) => params.has(name));
  if (form && params.get("editar") === acted) return pathname;
  const before = params.toString();
  params.delete("ok");
  if (!form) params.delete("error");
  if (params.toString() === before) return null;
  return params.size > 0 ? `${pathname}?${params}` : pathname;
}
