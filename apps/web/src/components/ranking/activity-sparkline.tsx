"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { ActivityTrend } from "@/lib/activity-trend";

// Recharts loads after the first load (D7). The box has a fixed size, so the swap from the empty
// placeholder to the chart cannot move the layout. The server renders the text alternative.
const SparklineChart = dynamic(() => import("./sparkline-chart"), {
  ssr: false,
  loading: () => <span className="block h-8 w-24" />,
});

/**
 * Decorative sparkline (hidden from assistive tech: the row carries the text alternative). The chart is
 * mounted when its box enters the viewport, so its reveal (a CSS wipe, off with reduced motion, see
 * `sparkline-chart.tsx`) plays in front of the reader instead of while it is off screen (SPEC013 / RF6).
 */
export function ActivitySparkline({ trend }: { trend: ActivityTrend }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    // Without IntersectionObserver the (decorative) chart is simply not drawn; the text stays.
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -5% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} aria-hidden="true" className="h-8 w-24 max-w-full shrink-0 overflow-hidden">
      {visible && <SparklineChart trend={trend} />}
    </div>
  );
}
