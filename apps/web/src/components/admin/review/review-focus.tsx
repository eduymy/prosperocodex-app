"use client";

import { useEffect, useRef } from "react";

/**
 * SPEC020 / RNF3 — The only client code of the review screen: after an action or a skip, focus goes to
 * the title of the item and the change is announced. `token` changes with every item or notice.
 * With a rejected field (WCAG 3.3.1) the focus goes to it instead, and its description says the error.
 */
export function ReviewFocus({ headingId, token, move, message }: { headingId: string; token: string; move: boolean; message: string }) {
  const live = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!move) return;
    // Routes kept hidden by the router may hold other forms: only a rendered field counts.
    const invalid = [...document.querySelectorAll<HTMLElement>('article [aria-invalid="true"]')].find((el) => el.getClientRects().length > 0);
    if (invalid) {
      invalid.focus({ preventScroll: true });
      // The whole block: label, field and message.
      (invalid.closest("[data-field]") ?? invalid).scrollIntoView({ block: "center", behavior: "instant" });
    } else document.getElementById(headingId)?.focus();
    if (live.current) live.current.textContent = message;
  }, [headingId, token, move, message]);
  return <p ref={live} role="status" className="sr-only" />;
}
