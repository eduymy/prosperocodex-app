"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { keepAnchorInView } from "@/lib/admin/keep-anchor";

// The first run of the document and a history traversal keep the scroll the browser restores.
let firstRun = true;
let traversed = false;
if (typeof window !== "undefined") window.addEventListener("popstate", () => (traversed = true));

/**
 * SPEC020 — The panel streams its content, so the jump to a `#…` happens before the target exists or before
 * what is above it has arrived. This puts the anchor in place again while the page is still growing.
 */
export function HashAnchor() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => {
    const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    const restored = traversed || (firstRun && !!entry && entry.type !== "navigate");
    // Deferred so that the second run of an effect in development still counts as the first one.
    const timer = setTimeout(() => {
      firstRun = false;
      traversed = false;
    });
    const stop = restored ? undefined : keepAnchorInView();
    return () => {
      clearTimeout(timer);
      stop?.();
    };
  }, [pathname, search]);

  // A link to the URL already shown changes nothing for the router: jump again. It also leaves the focus on
  // the target, when it can take it (SPEC021: "Editar" of a row, with its form below).
  useEffect(() => {
    let stop: (() => void) | undefined;
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[href*="#"]');
      // A link that opens a window (SPEC031) goes nowhere.
      if (!link || link.hasAttribute("aria-haspopup") || event.ctrlKey || event.metaKey || event.shiftKey || link.pathname !== window.location.pathname) return;
      const target = [...document.querySelectorAll<HTMLElement>(`[id="${CSS.escape(link.hash.slice(1))}"]`)].find(
        (el) => el.getClientRects().length > 0,
      );
      target?.focus({ preventScroll: true });
      if (link.href === window.location.href) {
        stop?.();
        stop = keepAnchorInView();
      }
    };
    // A rejected save of the matrix form focuses its field while the router scrolls to the top: bring it back.
    const onFocus = ({ target }: FocusEvent) => {
      if (!(target instanceof HTMLElement) || !target.matches('#editar [aria-invalid="true"]')) return;
      requestAnimationFrame(() => {
        const { top, bottom } = target.getBoundingClientRect();
        if (top < 0 || bottom > window.innerHeight) (target.closest("[data-field]") ?? target).scrollIntoView({ block: "center", behavior: "instant" });
      });
    };
    document.addEventListener("click", onClick);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("focusin", onFocus);
      stop?.();
    };
  }, []);
  return null;
}
