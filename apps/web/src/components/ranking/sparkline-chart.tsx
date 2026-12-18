"use client";

import { useSyncExternalStore } from "react";
import { Line, LineChart, YAxis } from "recharts";
import type { ActivityTrend, TrendDirection } from "@/lib/activity-trend";

// Theme tokens, each >= 3:1 against the page in both themes (WCAG 1.4.11). The direction also
// travels in the row's text, so colour is never the only channel.
const STROKES: Record<TrendDirection, string> = {
  up: "var(--success-foreground)",
  down: "var(--destructive)",
  flat: "var(--muted-foreground)",
};

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";
function subscribe(callback: () => void) {
  const mql = window.matchMedia(REDUCED_QUERY);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}
const usePrefersReducedMotion = () =>
  useSyncExternalStore(subscribe, () => window.matchMedia(REDUCED_QUERY).matches, () => true);

export const SPARKLINE_WIDTH = 96;
export const SPARKLINE_HEIGHT = 32;

/** Fixed-size line, no axes, no tooltip. Client island, loaded with `next/dynamic`. */
export default function SparklineChart({ trend }: { trend: ActivityTrend }) {
  const reduced = usePrefersReducedMotion();
  return (
    <LineChart
      width={SPARKLINE_WIDTH}
      height={SPARKLINE_HEIGHT}
      data={trend.points}
      margin={{ top: 4, right: 4, bottom: 4, left: 4 }}
      accessibilityLayer={false}
    >
      <YAxis hide domain={["dataMin", "dataMax"]} />
      <Line
        type="monotone"
        dataKey="value"
        stroke={STROKES[trend.direction]}
        strokeWidth={2}
        dot={false}
        activeDot={false}
        isAnimationActive={!reduced}
        animationDuration={800}
        animationEasing="ease-out"
      />
    </LineChart>
  );
}
