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
  return null;
}
