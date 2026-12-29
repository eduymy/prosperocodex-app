"use client";

import { Ban, CheckCircle2, CircleDashed, type LucideIcon } from "lucide-react";
import { useId, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { Bar, BarChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { matrixChartHeight, type MatrixData, type MatrixRow } from "@/lib/radar-matrix";
import type { State } from "@/lib/radar";

// Series colours are theme tokens: the dark tone of each state on the card in light mode and the
// light tone in dark mode, always >= 3:1 against the card (WCAG 1.4.11).
const CONFIG = {
  works: { label: "Funciona", color: "var(--success-foreground)" },
  partial: { label: "Parcial", color: "var(--warning-foreground)" },
  patched: { label: "Parcheado", color: "var(--destructive)" },
} satisfies ChartConfig;

const ICONS: Record<State, LucideIcon> = { works: CheckCircle2, partial: CircleDashed, patched: Ban };

const AXIS_WIDTH = 150;
const NAME_MAX = 20;

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";
function subscribe(callback: () => void) {
  const mql = window.matchMedia(REDUCED_QUERY);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}
const usePrefersReducedMotion = () =>
  useSyncExternalStore(subscribe, () => window.matchMedia(REDUCED_QUERY).matches, () => true);

type TickProps = { x?: number; y?: number; payload?: { value: string } };

/** Y axis tick: state icon + tool name + state text, so the state is never colour alone. */
function ToolTick({ x = 0, y = 0, payload, rows }: TickProps & { rows: Map<string, MatrixRow> }) {
  const row = payload ? rows.get(payload.value) : undefined;
  if (!row) return null;
  const Icon = ICONS[row.state];
  const name = row.name.length > NAME_MAX ? `${row.name.slice(0, NAME_MAX - 1)}…` : row.name;
  return (
    <g transform={`translate(${x - AXIS_WIDTH + 4},${y})`}>
      <Icon x={0} y={-17} width={14} height={14} stroke={`var(--color-${row.state})`} aria-hidden />
      <text x={20} y={-5} textAnchor="start" fontSize={12} fontWeight={600} fill="var(--foreground)">
        {name}
        <title>{row.name}</title>
      </text>
      <text x={20} y={10} textAnchor="start" fontSize={11} fill="var(--muted-foreground)">
        {row.stateLabel}
      </text>
    </g>
  );
}

type ShapeProps = { x?: number; y?: number; width?: number; height?: number; payload?: MatrixRow; active?: boolean };

/**
 * Range bar. The fill pattern also encodes the state: solid = works, hatched = partial,
 * dashed outline = patched. An arrow head marks "and later" (`firmware_max = null`).
 */
function RangeShape({ x = 0, y = 0, width = 0, height = 0, payload, active }: ShapeProps) {
  if (!payload) return null;
  const color = `var(--color-${payload.state})`;
  const patternId = `hatch-${payload.id}`;
  const w = Math.max(width, 3);
  return (
    <g>
      {active && (
        <rect
          x={x - 4}
          y={y - 4}
          width={w + (payload.openEnded ? 18 : 8)}
          height={height + 8}
          rx={5}
          fill="none"
          stroke="var(--ring)"
          strokeWidth={2}
        />
      )}
      {payload.state === "partial" && (
        <pattern id={patternId} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width={2.5} height={6} fill={color} />
        </pattern>
      )}
      <rect
        x={x}
        y={y}
        width={w}
        height={height}
        rx={3}
        fill={payload.state === "works" ? color : payload.state === "partial" ? `url(#${patternId})` : "none"}
        stroke={color}
        strokeWidth={payload.state === "works" ? 0 : 2}
        strokeDasharray={payload.state === "patched" ? "5 3" : undefined}
      />
      {payload.openEnded && (
        <path
          d={`M${x + w + 1},${y} L${x + w + 9},${y + height / 2} L${x + w + 1},${y + height} Z`}
          fill={color}
        />
      )}
    </g>
  );
}

function describe(row: MatrixRow, fwLabel: string) {
  return `${row.name}: ${row.stateLabel}, firmware ${row.rangeLabel}${row.coversFw ? "" : `, no cubre ${fwLabel}`}.`;
}

/**
 * Client island: horizontal range bars per tool, with the consulted version marked. Data comes resolved.
 * Keyboard: the chart is one tab stop; Up/Down (or Left/Right) walk the tools, Home/End jump, and the
 * selected tool is announced in a live region (Recharts' own arrow navigation did not follow the bars).
 */
export default function FirmwareMatrixChart({ data }: { data: MatrixData }) {
  const reduced = usePrefersReducedMotion();
  const helpId = useId();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const rows = new Map(data.rows.map((r) => [r.id, r]));
  const chartRows = data.rows.map((r) => ({ ...r, range: [r.min, r.max] }));
  const height = matrixChartHeight(data.rows.length);
  const last = data.rows.length - 1;
  const activeRow = activeIndex === null ? null : data.rows[activeIndex];

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const move = (to: number) => {
      event.preventDefault();
      setActiveIndex(Math.min(last, Math.max(0, to)));
    };
    const at = activeIndex ?? -1;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") move(at + 1);
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") move(at < 0 ? 0 : at - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(last);
    else if (event.key === "Escape") setActiveIndex(null);
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        role="group"
        tabIndex={0}
        aria-label={`Matriz visual de firmware para ${data.fwLabel}`}
        aria-describedby={helpId}
        onKeyDown={onKeyDown}
        onFocus={() => setActiveIndex((i) => i ?? 0)}
        onBlur={() => setActiveIndex(null)}
        className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <ChartContainer config={CONFIG} className="aspect-auto w-full" style={{ height }}>
          <BarChart
            data={chartRows}
            layout="vertical"
            margin={{ top: 22, right: 44, bottom: 0, left: 6 }}
            barCategoryGap={10}
            accessibilityLayer={false}
          >
            <XAxis
              type="number"
              domain={[data.axisMin, data.axisMax]}
              ticks={data.ticks}
              tickFormatter={(v: number) => v.toFixed(2)}
              tick={{ fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={false}
              allowDecimals={false}
              interval={0}
              label={{ value: "Firmware", position: "insideBottomRight", offset: 2, fontSize: 11, fill: "var(--muted-foreground)" }}
            />
            <YAxis
              type="category"
              dataKey="id"
              width={AXIS_WIDTH}
              interval={0}
              tickLine={false}
              axisLine={false}
              tick={<ToolTick rows={rows} />}
            />
            <ChartTooltip
              cursor={{ fill: "var(--muted)", opacity: 0.5 }}
              content={
                <ChartTooltipContent
                  labelFormatter={(_, payload) => (payload[0] as { payload?: MatrixRow } | undefined)?.payload?.name}
                  formatter={(item) => {
                    const row = item.payload as MatrixRow;
                    return `${row.stateLabel} · firmware ${row.rangeLabel}${row.coversFw ? "" : ` (no cubre ${data.fwLabel})`}`;
                  }}
                />
              }
            />
            <ReferenceLine
              x={data.fw}
              stroke="var(--foreground)"
              strokeWidth={2}
              strokeDasharray="4 3"
              ifOverflow="extendDomain"
              label={{ value: `Tu versión ${data.fwLabel}`, position: "top", fontSize: 11, fill: "var(--foreground)" }}
            />
            <Bar
              dataKey="range"
              barSize={18}
              shape={(props: ShapeProps) => (
                <RangeShape {...props} active={props.payload?.id === activeRow?.id} />
              )}
              isAnimationActive={!reduced}
            />
          </BarChart>
        </ChartContainer>
      </div>
      <p id={helpId} role="status" aria-live="polite" className="text-sm text-muted-foreground">
        {activeRow
          ? describe(activeRow, data.fwLabel)
          : "Usa las flechas arriba y abajo para recorrer las herramientas del gráfico."}
      </p>
    </div>
  );
}
