"use client";

import { useRef } from "react";
import { numberFormat } from "@/lib/number-format";
import { useReveal } from "./use-reveal";

type Props = {
  /** Final figure, computed on the server. */
  value: number;
  /** Decimals shown (default 0). */
  decimals?: number;
  /** Final text, when the server formats it its own way (e.g. `formatScore`). Defaults to the shared format. */
  finalText?: string;
  className?: string;
  /** Seconds. */
  duration?: number;
};

/**
 * Counter that runs from 0 up to `value` when it enters the viewport (SPEC013 / RF6). The server renders
 * the final figure, so without JS or with reduced motion that is what you see and nothing counts. The
 * visible digits are `aria-hidden` and a visually hidden copy carries the final number, so a screen reader
 * never hears the intermediate values. It uses the web's number format (`lib/number-format.ts`).
 */
export function AnimatedNumber({ value, decimals = 0, finalText, className, duration = 0.9 }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const fmt = numberFormat(decimals);
  const final = finalText ?? fmt.format(value);
  useReveal(ref, (el) => {
    const out = el.querySelector<HTMLElement>("[data-count]");
    if (!out) return;
    out.textContent = fmt.format(0);
    // A plain rAF tween: Motion's number `animate` would add its JS animation engine (~15 KB) to the
    // first load for a few lines of easing.
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / (duration * 1000));
      out.textContent = t >= 1 ? final : fmt.format(value * (1 - Math.pow(1 - t, 4)));
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  return (
    <span ref={ref} data-reveal="" className={className}>
      <span className="sr-only">{final}</span>
      <span aria-hidden data-count="" className="tabular-nums">
        {final}
      </span>
    </span>
  );
}
