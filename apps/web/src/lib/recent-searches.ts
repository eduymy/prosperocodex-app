/**
 * SPEC034 — The last searches of the visitor, as kept in `localStorage`. Pure. It imports nothing: it
 * ships to the browser.
 */

export const RECENT_SEARCHES_KEY = "recent-searches";
export const RECENT_SEARCHES_LIMIT = 5;

/** Same bounds as `MIN_QUERY_LENGTH` and `MAX_QUERY_LENGTH` of `search.ts` (the test checks it). */
const MIN_LENGTH = 2;
const MAX_LENGTH = 200;
/** A canonical version, as `format` of `firmware.ts` writes it ("9.00"). */
const FIRMWARE = /^(?:0|[1-9]\d?)\.\d{2}$/;

/** `fw` is the firmware chosen in the form, or "" if none was. */
export type RecentSearch = { q: string; fw: string };

const clean = (q: string) => q.replace(/[\s\p{Cc}]+/gu, " ").trim();

/** Identity of a search: same firmware and same text, whatever the case and the spare spaces. */
export const recentSearchKey = ({ q, fw }: RecentSearch) => `${fw}|${clean(q).toLowerCase()}`;

/** The entry if it is valid (with its text cleaned), else null. */
function toSearch(value: unknown): RecentSearch | null {
  if (typeof value !== "object" || value === null) return null;
  const { q, fw } = value as Record<string, unknown>;
  if (typeof q !== "string" || typeof fw !== "string") return null;
  const text = clean(q);
  if (text.length < MIN_LENGTH || text.length > MAX_LENGTH) return null;
  if (fw !== "" && !FIRMWARE.test(fw)) return null;
  return { q: text, fw };
}

/** Drops invalid and repeated entries (the first one wins) and what goes past the limit. */
function sanitize(values: readonly unknown[]): RecentSearch[] {
  const seen = new Map<string, RecentSearch>();
  for (const value of values) {
    const search = toSearch(value);
    if (search && !seen.has(recentSearchKey(search))) seen.set(recentSearchKey(search), search);
  }
  return [...seen.values()].slice(0, RECENT_SEARCHES_LIMIT);
}

/** The stored text as a list, newest first. Never throws: anything unreadable is an empty list. */
export function readRecentSearches(stored: string | null): RecentSearch[] {
  try {
    const value: unknown = JSON.parse(stored ?? "");
    return Array.isArray(value) ? sanitize(value) : [];
  } catch {
    return [];
  }
}

/** The list with `search` first. An invalid one changes nothing. */
export const addRecentSearch = (list: readonly RecentSearch[], search: RecentSearch): RecentSearch[] =>
  sanitize([search, ...list]);

export function removeRecentSearch(list: readonly RecentSearch[], search: RecentSearch): RecentSearch[] {
  const key = recentSearchKey(search);
  return list.filter((other) => recentSearchKey(other) !== key);
}

export const serializeRecentSearches = (list: readonly RecentSearch[]): string => JSON.stringify(list);
