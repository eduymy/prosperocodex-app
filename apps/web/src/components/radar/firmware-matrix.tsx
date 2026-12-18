"use client";

import dynamic from "next/dynamic";
import { matrixChartHeight, type MatrixData } from "@/lib/radar-matrix";

// Recharts is fetched only on this route and after the first load, so the table (rendered on the
// server by the page) is the initial content and the chart enhances it.
const FirmwareMatrixChart = dynamic(() => import("./firmware-matrix-chart"), {
  ssr: false,
  loading: () => (
    <p role="status" className="text-sm text-muted-foreground">
      Cargando gráfico…
    </p>
  ),
});

/**
 * The box reserves the final height of the chart (chart + gap + help line) while Recharts loads, so the
 * sections below do not move (CLS). The help line takes up to 3 lines on a phone and 1 from `sm`.
 */
export function FirmwareMatrix({ data }: { data: MatrixData }) {
  return (
    <div
      className="min-h-[calc(var(--matrix-h)+3.75rem)] sm:min-h-[calc(var(--matrix-h)+1.75rem)]"
      style={{ "--matrix-h": `${matrixChartHeight(data.rows.length)}px` } as React.CSSProperties}
    >
      <FirmwareMatrixChart data={data} />
    </div>
  );
}
