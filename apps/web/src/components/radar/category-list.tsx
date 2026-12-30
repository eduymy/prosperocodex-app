import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { StatusBadge } from "@/components/status-badge";
import { summarizeCategory, type KindGroup, type RadarEntry } from "@/lib/radar";
import { cn } from "@/lib/utils";
import { chevronClass, summaryClass } from "./disclosure";

type Item = Pick<RadarEntry, "name" | "state" | "stale">;

/** With large text the warnings of a closed category break into lines instead of pushing the chevron out. */
const WRAPS = "h-auto min-h-5 whitespace-normal";

type Props<T> = {
  groups: KindGroup<T>[];
  /** One `<li>` with its `key`: what a category shows when it is open. */
  renderRow: (item: T) => ReactNode;
};

/**
 * SPEC028 / D2, D3 — Verified tools folded by category. The closed line says how many there are, the first
 * names, and how many are still to be confirmed or have stale data: those warnings are never hidden.
 */
export function CategoryList<T extends Item>({ groups, renderRow }: Props<T>) {
  return (
    <div className="@container divide-y rounded-xl border">
      {groups.map((group) => {
        const { count, names, more, toConfirm, stale } = summarizeCategory(group.items);
        return (
          <details key={group.kind} className="group first:rounded-t-xl last:rounded-b-xl">
            <summary
              className={cn(
                summaryClass,
                "grid min-h-12 grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-3 px-3 py-2 @2xl:grid-cols-[13rem_minmax(0,1fr)_auto_auto] @2xl:px-4",
              )}
            >
              <h3 className="col-start-1 row-start-1 flex min-w-0 flex-wrap items-center gap-x-2 font-semibold">
                {group.label}
                <span className="min-w-7 rounded-full bg-field-tint px-1.5 text-center font-mono text-sm text-action">
                  {count}
                  <span className="sr-only">{count === 1 ? " herramienta" : " herramientas"}</span>
                </span>
              </h3>
              {(toConfirm > 0 || stale > 0) && (
                <span className="col-start-1 row-start-2 my-0.5 flex min-w-0 flex-wrap gap-1 @2xl:col-start-3 @2xl:row-start-1 @2xl:justify-end">
                  {toConfirm > 0 && <StatusBadge kind="matrix" status="partial" label={`${toConfirm} por confirmar`} className={WRAPS} />}
                  {stale > 0 && (
                    <StatusBadge
                      className={WRAPS}
                      kind="validity"
                      status="warning"
                      label={`${stale} ${stale === 1 ? "desfasada" : "desfasadas"}`}
                    />
                  )}
                </span>
              )}
              <span className="col-start-1 row-start-3 flex min-w-0 gap-1.5 text-sm text-muted-foreground @2xl:col-start-2 @2xl:row-start-1">
                <span className="truncate">{names.join(", ")}</span>
                {more > 0 && <span className="shrink-0">y {more} más</span>}
              </span>
              <ChevronDown
                aria-hidden
                className={cn(chevronClass, "col-start-2 row-span-3 row-start-1 @2xl:col-start-4 @2xl:row-span-1")}
              />
            </summary>
            <ul className="@container flex flex-col divide-y border-t bg-muted/40">{group.items.map(renderRow)}</ul>
          </details>
        );
      })}
    </div>
  );
}
