"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
import {
  controlsFromHref,
  isSearchLinkClick,
  showsConsoleCode,
  submitFields,
  submittedAfter,
  textToRestore,
  type Intent,
  type SearchControls,
} from "@/lib/search-live";
import { hrefFromFields, hrefWithFilters, INSTANT_FIELDS } from "@/lib/search-url";

const BUSY_DELAY_MS = 200;

const formFields = (form: HTMLFormElement) => new URLSearchParams(new FormData(form) as unknown as string[][]);

/** Writes the search on screen into the form, which React never remounts. */
function restoreControls(root: HTMLElement, controls: SearchControls, text: { q?: string; fw?: string }) {
  const form = root.querySelector("form");
  if (!form) return;
  for (const [name, value] of Object.entries(text)) {
    const input = form.querySelector<HTMLInputElement>(`input[name="${name}"]`);
    if (input) input.value = value;
  }
  const fw = form.querySelector<HTMLInputElement>('input[name="fw"]');
  if (fw && showsConsoleCode(fw.value, controls.fw)) fw.value = controls.fw;
  for (const [name, value] of [["orden", controls.order], ["desde", controls.since]]) {
    const select = form.querySelector<HTMLSelectElement>(`select[name="${name}"]`);
    if (select) select.value = value;
  }
  for (const box of form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
    box.checked = box.name === "estado" ? controls.onlyActive : controls.sources.includes(box.value);
  }
}

/**
 * SPEC025 / RF2, RF3 — Turns the native search form and the search links of the page into client navigations:
 * instant filters, a "Buscando…" mark after 200 ms and the number of results announced. Without JavaScript
 * none of this runs and the form is a plain GET.
 */
export function SearchLive({
  controls,
  form,
  children,
}: {
  controls: SearchControls;
  form: ReactNode;
  /** The results (or the help text): what is dimmed while a new search loads. */
  children?: ReactNode;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [slow, setSlow] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const announcementRef = useRef<HTMLSpanElement>(null);
  const shownRef = useRef<SearchControls | null>(null);
  const intentRef = useRef<Intent | null>(null);
  const targetRef = useRef<string | null>(null);
  const submittedRef = useRef(false);
  const busy = isPending && slow;
  const controlsKey = JSON.stringify(controls);

  const forget = () => {
    intentRef.current = null;
    targetRef.current = null;
    submittedRef.current = false;
  };

  // The last request wins: the router drops a navigation that a newer one replaces.
  const go = (href: string, intent: Intent) => {
    const root = rootRef.current;
    // A link changes the search without touching the form: set it now, or the next filter change or submit
    // would read the old controls and bring back what the link removed.
    if (intent === "link" && root && shownRef.current) {
      const previous = targetRef.current ? controlsFromHref(targetRef.current) : shownRef.current;
      const next = controlsFromHref(href);
      restoreControls(root, next, textToRestore(previous, next, false));
    }
    intentRef.current = intent;
    targetRef.current = href;
    submittedRef.current = submittedAfter(submittedRef.current, intent);
    if (announcementRef.current) announcementRef.current.textContent = "";
    startTransition(() => router.push(href, { scroll: false }));
  };

  useEffect(() => {
    if (!isPending) return;
    const timer = setTimeout(() => setSlow(true), BUSY_DELAY_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [isPending]);

  // Back and forward are not our navigations: whatever was pending no longer counts.
  useEffect(() => {
    window.addEventListener("popstate", forget);
    return () => window.removeEventListener("popstate", forget);
  }, []);
  // Neither does it once the page is left (hidden by `<Activity>`).
  useLayoutEffect(() => forget, []);

  // Once a search is on screen (ours, or back and forward): controls, then focus or announcement.
  useLayoutEffect(() => {
    if (isPending) return;
    const previous = shownRef.current;
    const intent = intentRef.current;
    const submitted = submittedRef.current;
    shownRef.current = controls;
    forget();
    const root = rootRef.current;
    if (!root || !previous || (intent === null && JSON.stringify(previous) === controlsKey)) return;
    restoreControls(root, controls, textToRestore(previous, controls, submitted));
    const heading = root.querySelector<HTMLElement>("[data-results-heading]");
    if (intent === "link") {
      // The clicked link is usually gone, which would leave the focus on <body>.
      const target = heading ?? root.querySelector<HTMLElement>('input[name="q"]');
      target?.scrollIntoView({ block: "nearest" });
      target?.focus({ preventScroll: true });
    } else if (announcementRef.current) {
      announcementRef.current.textContent = heading?.textContent ?? "";
    }
    // `controls` is a new object on every render; its content is `controlsKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPending, controlsKey]);

  return (
    <div
      ref={rootRef}
      // Read by the submit button of the form (`group-data-busy/live`), which shows a spinner.
      data-busy={busy || undefined}
      className="group/live flex flex-col gap-4"
      onChange={(event) => {
        const field = event.target as HTMLInputElement;
        if (!field.form || !(INSTANT_FIELDS as readonly string[]).includes(field.name)) return;
        const current = new URL(targetRef.current ?? window.location.href, window.location.origin);
        go(hrefWithFilters(current.searchParams, formFields(field.form)), "filter");
      }}
      onSubmit={(event) => {
        event.preventDefault();
        const sent = event.target as HTMLFormElement;
        go(hrefFromFields(submitFields(formFields(sent), targetRef.current)), "submit");
        // On touch screens the keyboard would hide the results. The count is announced all the same.
        const field = document.activeElement;
        if (field instanceof HTMLInputElement && sent.contains(field) && matchMedia("(pointer: coarse)").matches) field.blur();
      }}
    >
      {form}
      <div
        aria-busy={busy}
        // No `cn` here: it would add 10 KB of tailwind-merge to the page.
        className={`transition-opacity motion-reduce:transition-none ${busy ? "opacity-50" : ""}`}
        // Capture: runs before `<Link>`, which then leaves the navigation to us.
        onClickCapture={(event) => {
          const href = (event.target as Element).closest("a")?.getAttribute("href") ?? null;
          if (!isSearchLinkClick(event, href)) return;
          event.preventDefault();
          go(href, "link");
        }}
      >
        {children}
      </div>
      {/* Always mounted, so screen readers hear it change. Fixed: showing it moves nothing. */}
      <p
        role="status"
        className={
          busy
            ? "fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-4xl border border-input bg-popover px-4 py-2 text-sm font-medium text-popover-foreground shadow-md"
            : "sr-only"
        }
      >
        {busy && "Buscando…"}
        <span ref={announcementRef} />
      </p>
    </div>
  );
}
