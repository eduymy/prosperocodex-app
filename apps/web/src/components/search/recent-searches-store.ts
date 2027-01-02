"use client";

import {
  addRecentSearch,
  readRecentSearches,
  RECENT_SEARCHES_KEY,
  removeRecentSearch,
  serializeRecentSearches,
  type RecentSearch,
} from "@/lib/recent-searches";

/** SPEC034 — Browser side of the recent searches. Nothing of this reaches the server. */

const listeners = new Set<() => void>();

/** The stored text, which is stable between changes: what `useSyncExternalStore` needs. */
export function recentSearchesSnapshot(): string {
  try {
    return localStorage.getItem(RECENT_SEARCHES_KEY) ?? "";
  } catch {
    return "";
  }
}

export const recentSearchesServerSnapshot = () => "";

/** False if the browser would not write. */
function write(list: RecentSearch[]): boolean {
  try {
    if (list.length === 0) localStorage.removeItem(RECENT_SEARCHES_KEY);
    else localStorage.setItem(RECENT_SEARCHES_KEY, serializeRecentSearches(list));
  } catch {
    return false;
  }
  listeners.forEach((l) => l());
  return true;
}

const stored = () => readRecentSearches(recentSearchesSnapshot());

export const rememberSearch = (search: RecentSearch) => write(addRecentSearch(stored(), search));

export const forgetSearch = (search: RecentSearch) => write(removeRecentSearch(stored(), search));

export const forgetAllSearches = () => write([]);

export function subscribeRecentSearches(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}
