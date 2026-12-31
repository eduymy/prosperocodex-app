import { ChevronDown } from "lucide-react";
import { createElement } from "react";
import { AlertSummary, BESIDE_THUMB, StretchedTitle, Thumb, THUMB_GRID, TodayMark, UNDER_THUMB, When } from "@/components/alerts/alert-parts";
import { StaggerItem } from "@/components/motion/reveal";
import { RemoteImage } from "@/components/remote-image";
import { alertTypeIcon } from "@/lib/alert-type-icons";
import { formatAge } from "@/lib/alerts";
import { isToday, type AppsUnit } from "@/lib/alerts-groups";
import { alertSummary } from "@/lib/alerts-summary";
import { ICON_SIZE, isAllowedIconUrl } from "@/lib/app-image";
import { cn } from "@/lib/utils";

/** Icons shown with the group closed. */
const STACK_SIZE = 8;

/**
 * The new apps of one catalog as a full-width block (SPEC026 / D1), closed until asked for. The summary holds
 * no links; each app inside keeps its own link, source, date and firmware.
 */
export function AppsGroup({ unit, now }: { unit: AppsUnit; now: Date }) {
  const n = unit.items.length;
  const [latest] = unit.items;
  const icons = unit.items.map((a) => a.imageUrl).filter(isAllowedIconUrl).slice(0, STACK_SIZE);
  return (
    <StaggerItem as="li" className="@container col-span-full mb-3 min-w-0">
      <details data-today={unit.todayCount > 0 || undefined} className="group/apps rounded-3xl bg-field-tint shadow-[0_0_0_1px_var(--field-line),0_6px_0_-1px_var(--field-tint),0_6px_0_0_var(--field-line),0_12px_0_-2px_var(--field-tint),0_12px_0_-1px_var(--field-line)] open:shadow-[0_0_0_1px_var(--field-line)]">
        <summary className="grid cursor-pointer list-none grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2.5 rounded-3xl px-3.5 py-3.5 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:px-5 sm:py-4 [&::-webkit-details-marker]:hidden">
          <span aria-hidden className="self-start font-display text-3xl leading-none font-bold text-action @max-[14rem]:col-span-full sm:row-span-2 sm:text-[2.75rem]">
            {n}
          </span>
          <span className="flex min-w-0 flex-col gap-1 wrap-anywhere @max-[14rem]:col-span-full sm:col-span-2">
            <span className="text-[1.0625rem] leading-snug font-bold">
              {n} apps nuevas en {unit.source}
            </span>
            <span className="flex flex-wrap gap-x-3 text-xs wrap-anywhere text-muted-foreground">
              {unit.todayCount > 0 && <span className="font-bold text-action">{unit.todayCount} de hoy</span>}
              <span>La última: {latest.title}</span>
              <span>{unit.source}</span>
              <time dateTime={latest.publishedAt}>{formatAge(latest.publishedAt, now)}</time>
            </span>
          </span>
          <span aria-hidden className="col-span-full flex min-w-0 items-center overflow-hidden p-0.5 sm:col-span-1 sm:col-start-2">
            {icons.map((src) => (
              <span key={src} className="-mr-2 block size-10 shrink-0 overflow-hidden rounded-xl bg-card ring-2 ring-field-tint">
                <RemoteImage
                  src={src}
                  alt=""
                  {...ICON_SIZE}
                  sizes="40px"
                  unoptimized={src.endsWith(".svg")}
                  className="size-full object-cover"
                  fallback={createElement(alertTypeIcon(latest.icon), { className: "m-2.5 size-5 opacity-70" })}
                />
              </span>
            ))}
            {n > icons.length && <span className="ml-4 shrink-0 font-bold text-action">+{n - icons.length}</span>}
          </span>
          <span className="col-span-full flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-action px-4 font-semibold text-action-foreground sm:col-span-1 sm:col-start-3 sm:justify-self-end">
            <span className="group-open/apps:hidden">Ver las {n}</span>
            <span className="hidden group-open/apps:inline">Cerrar</span>
            <ChevronDown aria-hidden className="size-4 transition-transform group-open/apps:rotate-180" />
          </span>
        </summary>
        <ul className="grid grid-cols-1 gap-2 px-3 pb-3 sm:grid-cols-2 min-[56.25rem]:grid-cols-3">
          {unit.items.map((a) => (
            <li key={a.url + a.title} className="@container min-w-0 rounded-2xl bg-card p-2">
              <div className={cn(THUMB_GRID, "relative h-full content-center gap-x-2.5 gap-y-0.5")}>
                <Thumb alert={a} className="col-start-1 row-start-1 !w-11 self-center @max-[13rem]:hidden sm:row-span-3 [&>span]:!w-11" />
                <StretchedTitle alert={a} className={cn(BESIDE_THUMB, "wrap-anywhere @max-[13rem]:col-span-full")} />
                <AlertSummary text={alertSummary(a)} className={cn(UNDER_THUMB, "sm:@min-[13rem]:col-start-2")} />
                <div className={cn(UNDER_THUMB, "flex flex-col items-start gap-0.5 sm:@min-[13rem]:col-start-2")}>
                  <span className="text-xs wrap-anywhere text-muted-foreground">{a.source}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <When alert={a} now={now} />
                    {isToday(a.publishedAt, now) && <TodayMark />}
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </details>
    </StaggerItem>
  );
}
