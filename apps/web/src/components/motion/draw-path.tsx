"use client";

import { useRef, type ReactNode } from "react";
import { animate } from "motion/mini";
import { useReveal } from "./use-reveal";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Wraps an inline SVG and draws its strokes (`path`, `line`, `polyline`) from start to end when it enters
 * the viewport (SPEC013 / RF6). Fully visible without JS or with reduced motion. For strokes that appear
 * later (lazy Recharts), render the SVG inside this wrapper once it is ready.
 */
export function DrawPath({ children, className, duration = 0.9 }: { children: ReactNode; className?: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useReveal(ref, (el) => {
    for (const shape of el.querySelectorAll<SVGGeometryElement>("svg path, svg line, svg polyline")) {
      if (shape.getAttribute("stroke") === "none" || shape.getAttribute("fill") !== "none") continue;
      const length = shape.getTotalLength();
      if (!(length > 0)) continue;
      animate(shape, { strokeDasharray: [`${length} ${length}`, `${length} ${length}`], strokeDashoffset: [length, 0] }, { duration, ease: EASE });
    }
  });
  return (
    <span ref={ref} data-reveal="" className={className}>
      {children}
    </span>
  );
}

/** Bar that grows from the left (`scaleX` 0 → 1) when it enters the viewport. The width comes from `style`. */
export function GrowBar({ className, style }: { className?: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLSpanElement>(null);
  useReveal(ref, (el) => {
    animate(el, { transform: ["scaleX(0)", "scaleX(1)"] }, { duration: 0.8, ease: EASE });
  });
  return <span ref={ref} aria-hidden data-reveal="" className={className} style={{ ...style, transformOrigin: "left" }} />;
}
