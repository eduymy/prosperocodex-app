"use client";

import dynamic from "next/dynamic";
import type { ActivityTrend } from "@/lib/activity-trend";

// Recharts loads after the first load (D7). The box has a fixed size, so the swap from the empty
// placeholder to the chart cannot move the layout. The server renders the text alternative.
const SparklineChart = dynamic(() => import("./sparkline-chart"), {
  ssr: false,
  loading: () => <span className="block h-8 w-24" />,
});

/** Decorative sparkline (hidden from assistive tech: the row carries the text alternative). */
export function ActivitySparkline({ trend }: { trend: ActivityTrend }) {
  return (
    <div aria-hidden="true" className="h-8 w-24 shrink-0">
      <SparklineChart trend={trend} />
    </div>
  );
}
