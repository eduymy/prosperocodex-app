"use client";

import type { MouseEvent } from "react";
import { visibleMain } from "@/lib/visible-main";

/**
 * "Saltar al contenido" (WCAG 2.4.1). A native `#contenido` jump adds a history entry without Next's state,
 * and going back to it changes the URL but not the page (SPEC022 / RF7). So with JS it only moves the focus
 * and the scroll; without JS the `href` still works. No `cn`: this loads on every page.
 */
function skip(event: MouseEvent<HTMLAnchorElement>) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const main = visibleMain();
  if (!main) return;
  event.preventDefault();
  main.focus({ preventScroll: true });
  main.scrollIntoView();
}

export function SkipLink() {
  return (
    <a
      href="#contenido"
      onClick={skip}
      className="sr-only rounded-lg bg-background px-4 py-2 text-sm font-medium text-foreground ring-2 ring-ring focus:not-sr-only focus:fixed focus:block focus:top-2 focus:left-2 focus:z-[60]"
    >
      Saltar al contenido
    </a>
  );
}
