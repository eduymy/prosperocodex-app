"use client";

import { X } from "lucide-react";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { readRecentSearches, recentSearchKey, type RecentSearch } from "@/lib/recent-searches";
import { searchHref } from "@/lib/search-url";
import {
  forgetAllSearches,
  forgetSearch,
  recentSearchesServerSnapshot,
  recentSearchesSnapshot,
  subscribeRecentSearches,
} from "./recent-searches-store";

// Plain strings, no `cn` and no `Button`: they would add tailwind-merge to the page.
const FOCUS =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/**
 * SPEC034 / RF3, RF4 — The last searches, with a button to remove each one. Nothing until the browser
 * has been read, or if there are none.
 */
export function RecentSearches({ fieldId }: { /** Where the focus goes when the list is gone. */ fieldId: string }) {
  const stored = useSyncExternalStore(
    subscribeRecentSearches,
    recentSearchesSnapshot,
    recentSearchesServerSnapshot,
  );
  const searches = readRecentSearches(stored);
  const listRef = useRef<HTMLUListElement>(null);
  // Position of the removed row, until the list without it is on screen.
  const removedRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const removed = removedRef.current;
    if (removed === null) return;
    removedRef.current = null;
    const buttons = listRef.current?.querySelectorAll("button");
    // The next one, which now holds that position; else the previous one; else the field.
    const target = buttons?.length
      ? buttons[Math.min(removed, buttons.length - 1)]
      : document.getElementById(fieldId);
    target?.focus();
  }, [stored, fieldId]);

  const remove = (search: RecentSearch, index: number) => {
    removedRef.current = index;
    if (!forgetSearch(search)) removedRef.current = null;
  };

  const removeAll = () => {
    removedRef.current = 0;
    if (!forgetAllSearches()) removedRef.current = null;
  };

  if (searches.length === 0) return null;

  return (
    <section aria-labelledby="recent-searches-title" className="mt-6 flex w-full max-w-2xl flex-col gap-3">
      <div>
        <h2 id="recent-searches-title" className="text-base font-semibold">
          Tus últimas búsquedas
        </h2>
        <p className="text-sm text-muted-foreground">Se guardan solo en este navegador.</p>
      </div>
      <ul ref={listRef} className="-mx-2 flex flex-col divide-y divide-border border-y border-border">
        {searches.map((search, index) => (
          <li key={recentSearchKey(search)} className="flex items-center gap-2 py-1">
            {/*
              A plain <a>, not <Link>: its prefetch would send the saved searches to the server without a
              click. `SearchLive` turns the click into a client navigation all the same.
            */}
            <a
              href={searchHref(search)}
              className={`flex min-h-11 min-w-0 flex-1 flex-wrap content-center items-center gap-x-3 rounded-2xl px-2 py-1 text-sm hover:bg-muted ${FOCUS}`}
            >
              {/* Three lines at most: a 200-character search would take half a phone screen. */}
              <span className="line-clamp-3 max-w-full min-w-0 font-medium underline underline-offset-4 wrap-anywhere">
                {search.q}
              </span>
              {search.fw && <span className="text-muted-foreground">Firmware {search.fw}</span>}
            </a>
            <button
              type="button"
              aria-label={`Quitar la búsqueda «${search.q}»${search.fw ? `, firmware ${search.fw}` : ""}`}
              onClick={() => remove(search, index)}
              className={`flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground ${FOCUS}`}
            >
              <X aria-hidden className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={removeAll}
        className={`min-h-10 w-fit cursor-pointer rounded-4xl border border-input px-4 text-sm font-medium hover:bg-muted ${FOCUS}`}
      >
        Borrar todo
      </button>
    </section>
  );
}
