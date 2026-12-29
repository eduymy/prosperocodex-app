"use client";

import { useEffect, type RefObject } from "react";

/** True when the page may move things: JS is running and the user did not ask for reduced motion. */
export function motionAllowed(): boolean {
  return typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Calls `run` once, the first time `ref` enters the viewport (`once`). Elements are marked
 * `data-revealed` first, which releases the CSS hiding rule (see `globals.css`); `run` starts its
 * animation in the same task, so there is no painted frame between the two. If motion is not allowed or
 * IntersectionObserver is missing, it only marks the element and does not animate.
 */
export function useReveal(ref: RefObject<HTMLElement | null>, run: (el: HTMLElement) => void, margin = "0px 0px -10% 0px") {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const show = () => {
      el.setAttribute("data-revealed", "");
      if (motionAllowed()) run(el);
    };
    if (!motionAllowed() || typeof IntersectionObserver === "undefined") {
      el.setAttribute("data-revealed", "");
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          show();
        }
      },
      { rootMargin: margin },
    );
    io.observe(el);
    return () => io.disconnect();
    // `run` is a stable closure over props that never change for a mounted element.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, margin]);
}

/**
 * Like `useReveal`, for each `[data-reveal-item]` child on its own: `run` gets the item and its position
 * among the ones that enter at the same time. Mount the container again (with a `key`) if its items change.
 */
export function useRevealEach(ref: RefObject<HTMLElement | null>, enabled: boolean, run: (el: HTMLElement, position: number) => void) {
  useEffect(() => {
    if (!enabled || !ref.current) return;
    const items = ref.current.querySelectorAll<HTMLElement>(":scope > [data-reveal-item]:not([data-revealed])");
    if (!motionAllowed() || typeof IntersectionObserver === "undefined") {
      items.forEach((item) => item.setAttribute("data-revealed", ""));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries
        .filter((e) => e.isIntersecting)
        .forEach((e, position) => {
          io.unobserve(e.target);
          e.target.setAttribute("data-revealed", "");
          run(e.target as HTMLElement, position);
        });
    });
    items.forEach((item) => io.observe(item));
    return () => io.disconnect();
    // Same as above: `run` is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, enabled]);
}
