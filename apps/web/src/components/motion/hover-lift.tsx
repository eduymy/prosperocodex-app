"use client";

import { useState, type ReactNode } from "react";
import * as m from "motion/react-m";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

/**
 * Lifts its content a few px on hover and when something inside has keyboard focus (SPEC013 / RF6).
 * The shadow comes from CSS (`hover:` and `focus-within:`), so it works without JS; the lift is a spring
 * from Motion (`m.div`, features loaded by `MotionProvider`). With reduced motion nothing moves
 * (`useReducedMotion`) and only the shadow remains. Hover is never the only cue: links keep their own
 * focus ring and underline.
 */
export function HoverLift({ children, className, lift = 4 }: { children: ReactNode; className?: string; lift?: number }) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const reduced = useReducedMotion();
  return (
    <m.div
      initial={false}
      animate={{ y: !reduced && (hover || focus) ? -lift : 0 }}
      transition={{ type: "spring", stiffness: 420, damping: 30 }}
      onHoverStart={() => setHover(true)}
      onHoverEnd={() => setHover(false)}
      onFocusCapture={(e) => setFocus(e.target instanceof HTMLElement && e.target.matches(":focus-visible"))}
      onBlurCapture={() => setFocus(false)}
      className={cn("transition-shadow duration-200 hover:shadow-md focus-within:shadow-md", className)}
    >
      {children}
    </m.div>
  );
}
