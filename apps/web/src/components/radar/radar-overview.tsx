import { ChevronDown, ChevronRight } from "lucide-react";
import Link from "next/link";
import { GrowBar } from "@/components/motion/draw-path";
import { formatDate } from "@/lib/format";
import { firmwarePath } from "@/lib/radar";
import { buildTiers, type CoverageRow, type Overview, type Tier } from "@/lib/radar-overview";
import { cn } from "@/lib/utils";
import { chevronClass, summaryClass } from "./disclosure";

const list = new Intl.ListFormat("es", { type: "conjunction" });

const TAG = "rounded-full bg-action px-2 py-0.5 text-xs font-semibold text-action-foreground";
/** Grid of a tier and of its versions: the bar takes its own line until there is room beside the label. */
const GRID =
  "grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1.5 px-3 @2xl:grid-cols-[11rem_minmax(0,1fr)_8rem_auto] @2xl:gap-x-4 @2xl:px-4";

/** The part every version of the tier reaches: solid. */
const SOLID = "absolute inset-y-0 left-0 block bg-action";
/** The part that depends on the version: hollow, with an outline, so it differs in shape too (D4). */
const HOLLOW = "absolute inset-y-0 left-0 block rounded-full border-[1.5px] border-action bg-range";

/**
 * Decorative: every figure it draws is written next to it. `max` above `min` adds the hollow part, and
 * `mark` draws where the consulted version stands.
 */
function Bar({ min, max = min, scale, mark, className }: { min: number; max?: number; scale: number; mark?: number; className?: string }) {
  const width = (n: number) => `${(n / scale) * 100}%`;
  return (
    <span aria-hidden className={cn("relative block min-w-0 rounded-full bg-muted", className)}>
      {max > min && <GrowBar className={HOLLOW} style={{ width: width(max) }} />}
      {min > 0 && <GrowBar className={cn(SOLID, max > min ? "rounded-l-full" : "rounded-full")} style={{ width: width(min) }} />}
      {mark !== undefined && (
        <span className="absolute -inset-y-1.5 -ml-0.5 block w-[3px] rounded-full bg-foreground ring-2 ring-background" style={{ left: width(mark) }} />
      )}
    </span>
  );
}

function VersionRow({ row, scale, marked }: { row: CoverageRow; scale: number; marked: boolean }) {
  return (
    <li>
      <Link
        href={firmwarePath(row.version)}
        aria-current={marked ? "true" : undefined}
        className={cn(
          GRID,
          "min-h-11 border-l-4 border-transparent py-2 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          marked && "border-action bg-field-tint hover:bg-field-tint",
        )}
      >
        <span className="col-start-1 row-start-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 @2xl:row-span-2 @2xl:flex-col @2xl:items-start">
          <span className="font-mono font-semibold underline underline-offset-4">{row.version}</span>
          {marked && <span className={TAG}>Tu firmware</span>}
        </span>
        <Bar
          min={row.verified}
          scale={scale}
          className="col-span-3 col-start-1 row-start-2 h-2 bg-border @2xl:col-span-1 @2xl:col-start-2 @2xl:row-start-1"
        />
        <span className="col-start-2 row-start-1 text-right @2xl:col-start-3 @2xl:row-span-2">
          <span className="font-mono font-semibold tabular-nums">{row.verified}</span>{" "}
          <span className="text-xs text-muted-foreground">{row.verified === 1 ? "verificada" : "verificadas"}</span>
        </span>
        <span className="col-span-3 col-start-1 row-start-3 text-xs text-muted-foreground @2xl:col-span-1 @2xl:col-start-2 @2xl:row-start-2">
          {row.works} {row.works === 1 ? "funciona" : "funcionan"} · {row.partial} por confirmar
          <span className="sr-only">. Ver el detalle de {row.version}</span>
        </span>
        <ChevronRight
          aria-hidden
          className="col-start-3 row-start-1 size-4 text-muted-foreground @2xl:col-start-4 @2xl:row-span-2"
        />
      </Link>
    </li>
  );
}

function TierItem({ tier }: { tier: Tier }) {
  const marked = tier.rows.find((r) => r.version === tier.marked);
  const versions = list.format(tier.rows.map((r) => r.version).reverse());
  return (
    <details open={tier.open} className="group first:rounded-t-xl last:rounded-b-xl">
      <summary className={cn(summaryClass, GRID, "py-3")}>
        <div className="col-start-1 row-start-1 flex min-w-0 flex-col items-start gap-0.5">
          <h3 className="font-display text-xl font-bold">{tier.label}</h3>
          <span className="text-xs text-muted-foreground">
            <span className="sr-only">{tier.rows.length === 1 ? "Versión " : "Versiones "}</span>
            {versions}
          </span>
          {marked && (
            <span className={TAG}>
              Tu firmware: {marked.version} · {marked.verified}
            </span>
          )}
        </div>
        <Bar
          min={tier.minVerified}
          max={tier.maxVerified}
          scale={tier.scale}
          mark={marked?.verified}
          className="col-span-3 col-start-1 row-start-2 h-4.5 @2xl:col-span-1 @2xl:col-start-2 @2xl:row-start-1"
        />
        <span className="col-start-2 row-start-1 flex flex-col items-end @2xl:col-start-3">
          <span className="font-mono text-2xl font-bold tabular-nums">
            {tier.countLabel}
            <span className="sr-only"> herramientas</span>
          </span>
          <span className="text-xs text-muted-foreground">
            {tier.minVerified !== tier.maxVerified ? "según la versión" : tier.rows.length === 1 ? "verificadas" : "en todas"}
          </span>
        </span>
        <ChevronDown aria-hidden className={cn(chevronClass, "col-start-3 row-start-1 @2xl:col-start-4")} />
      </summary>
      <ul aria-label={`Versiones de ${tier.label}`} className="divide-y border-t bg-muted/40">
        {tier.rows.map((row) => (
          <VersionRow key={row.version} row={row} scale={tier.scale} marked={row.version === tier.marked} />
        ))}
      </ul>
    </details>
  );
}

/**
 * SPEC028 / D4–D6 — How many verified tools cover each tier of firmware versions, with the same scale. A tier
 * is a native `<details>`; open, it lists its versions with their counts and the link to each detail. `fw` is
 * the consulted version, which opens and marks its tier.
 */
export function RadarOverview({ overview, fw }: { overview: Overview; fw: string | null }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-4.5 shrink-0 rounded-full bg-action" />
          La versión del tramo con menos
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-4.5 shrink-0 rounded-full border-[1.5px] border-action bg-range" />
          Hasta la que más: depende de la versión
        </span>
      </p>
      <div className="@container divide-y rounded-xl border">
        {/* The key resets what was opened by hand when the consulted version moves the open tier. */}
        {buildTiers(overview, fw).map((tier) => (
          <TierItem key={`${tier.id}-${tier.open}`} tier={tier} />
        ))}
      </div>
    </div>
  );
}

/** Source line of the overview: the matrix is verified by hand, with a date. */
export function overviewNote(overview: Overview): string {
  return overview.lastVerifiedAt
    ? `${overview.total} herramientas en la matriz. Última verificación: ${formatDate(overview.lastVerifiedAt)}.`
    : "La matriz verificada está vacía por ahora.";
}
