"use client";

import dynamic from "next/dynamic";
import type { MatrixData } from "@/lib/radar-matrix";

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

export function FirmwareMatrix({ data }: { data: MatrixData }) {
  return <FirmwareMatrixChart data={data} />;
}
