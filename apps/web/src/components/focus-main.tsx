"use client";

import { useEffect } from "react";
import { visibleMain } from "@/lib/visible-main";

// True once the first template has mounted, i.e. the page that was loaded from the server.
let firstMountDone = false;

/**
 * After a client-side navigation Next keeps the focus where it was (on `<body>` once the clicked link is
 * gone), so a keyboard or screen-reader user restarts from the top of the page. The public template
 * remounts on every route change, so this effect runs once per navigation: it moves the focus to
 * `<main id="contenido" tabIndex={-1}>` without scrolling (Next already handles the scroll). It does
 * nothing on the first load, where the browser starts at the top and the skip link works as usual.
 */
export function FocusMain() {
  useEffect(() => {
    if (!firstMountDone) {
      firstMountDone = true;
      return;
    }
    visibleMain()?.focus({ preventScroll: true });
  }, []);
  return null;
}
