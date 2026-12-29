"use client";

import { useEffect, useLayoutEffect } from "react";
import { visibleMain } from "@/lib/visible-main";

// True once the first template has mounted, i.e. the page that was loaded from the server.
let firstMountDone = false;

/**
 * After a client-side navigation Next keeps the focus where it was (on `<body>` once the clicked link is
 * gone), so a keyboard or screen-reader user restarts from the top of the page. The public template
 * remounts on every route change, so this effect runs once per navigation: it moves the focus to
 * `<main id="contenido" tabIndex={-1}>` without scrolling (Next already handles the scroll). It does
 * nothing on the first load, where the browser starts at the top and the skip link works as usual.
 *
 * Its layout cleanup runs when the page is left (hidden by `<Activity>` or unmounted), inside the view
 * transition update and before Next scrolls to the top: it sets `data-nav-jump` on `<html>` when the menu pill
 * must not slide (SPEC022 / D9): with reduced motion, or when the old page was scrolled and the whole header is
 * not fixed (D10: narrow or very low windows), because the pill would fly in from above.
 */
export function FocusMain() {
  useLayoutEffect(
    () => () => {
      const fixedHeader = matchMedia("(min-width: 48rem) and (min-height: 30rem)").matches;
      const jump = (window.scrollY > 0 && !fixedHeader) || matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.documentElement.toggleAttribute("data-nav-jump", jump);
    },
    [],
  );
  useEffect(() => {
    if (!firstMountDone) {
      firstMountDone = true;
      return;
    }
    visibleMain()?.focus({ preventScroll: true });
  }, []);
  return null;
}
