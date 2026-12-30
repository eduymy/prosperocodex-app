"use client";

import { useEffect, type ReactNode } from "react";

// Outside the component: the list may be mounted again while the next page loads.
let pressed = false;

/**
 * SPEC030 / D11 — After "Anterior" or "Siguiente" the focus goes to the heading of the list (`target`), where
 * the view already is: it stayed on the link, below the new rows, or on `<body>` when the link was gone.
 */
export function PagerFocus({ target, page, children }: { target: string; page: number; children: ReactNode }) {
  useEffect(() => {
    if (!pressed) return;
    pressed = false;
    document.getElementById(target)?.focus({ preventScroll: true });
  }, [target, page]);
  return (
    <div
      onClick={(e) => {
        const newTab = e.ctrlKey || e.metaKey || e.shiftKey || e.altKey;
        if (!newTab && (e.target as Element).closest("a")) pressed = true;
      }}
    >
      {children}
    </div>
  );
}
