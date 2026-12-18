"use client";

import { useEffect, type ReactNode } from "react";
import { LazyMotion, MotionConfig } from "motion/react";

const loadFeatures = () => import("./motion-features").then((mod) => mod.default);

/**
 * Minimal client provider of the public pages (SPEC013 / D4): `LazyMotion` with `domAnimation` loaded
 * lazily (`m` components only), and `MotionConfig reducedMotion="user"`, which turns transform and layout
 * animations off when the user prefers reduced motion (fades stay). It lives in `(public)/layout.tsx`,
 * so `/admin` never loads it. When it hydrates it sets `data-hydrated` on <html>: the CSS fail-safe for
 * `[data-reveal]` stops once that attribute exists.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    document.documentElement.setAttribute("data-hydrated", "");
  }, []);
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={loadFeatures} strict>
        {children}
      </LazyMotion>
    </MotionConfig>
  );
}
