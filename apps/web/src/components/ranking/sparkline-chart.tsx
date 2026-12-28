"use client";

import { Line, LineChart, YAxis } from "recharts";
import type { ActivityTrend, TrendDirection } from "@/lib/activity-trend";

// Theme tokens, each >= 3:1 against the page in both themes (WCAG 1.4.11). The direction also
// travels in the row's text, so colour is never the only channel.
const STROKES: Record<TrendDirection, string> = {
  up: "var(--success-foreground)",
  down: "var(--destructive)",
  flat: "var(--muted-foreground)",
};

export const SPARKLINE_WIDTH = 96;
export const SPARKLINE_HEIGHT = 32;

/**
 * Fixed-size line, no axes, no tooltip. Client island, loaded with `next/dynamic`. Recharts' animation is
 * off: it painted the finished line for a frame before drawing it. The `.spark-wipe` class (globals.css)
 * reveals it from the left from the first paint instead, and does nothing with reduced motion.
 */
export default function SparklineChart({ trend }: { trend: ActivityTrend }) {
  return (
    <div className="spark-wipe">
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
          isAnimationActive={false}
        />
      </LineChart>
    </div>
  );
}
