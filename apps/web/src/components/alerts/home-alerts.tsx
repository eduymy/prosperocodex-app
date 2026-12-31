import Link from "next/link";
import { AlertSummary, BESIDE_THUMB, hasVideoThumb, Thumb, THUMB_GRID, TodayMark, UNDER_THUMB } from "@/components/alerts/alert-parts";
import { RowBody, rowClass } from "@/components/alerts/alert-row";
import { olderVersionsLabel } from "@/components/alerts/older-versions";
import { Stagger, StaggerItem } from "@/components/motion/reveal";
import { formatAge } from "@/lib/alerts";
import { listKey, type AlertUnit, type AppsUnit } from "@/lib/alerts-groups";
import { alertSummary } from "@/lib/alerts-summary";
import { cn } from "@/lib/utils";

const linkClass =
  "inline-flex min-h-6 items-center rounded-sm underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** An app group in the home page: it opens in `/alertas`; the newest app keeps its link, source and date here. */
function HomeApps({ unit, now, lead }: { unit: AppsUnit; now: Date; lead: boolean }) {
  const [latest] = unit.items;
  return (
    <StaggerItem as="li" className={cn("@container min-w-0 self-start rounded-2xl p-2", lead && "md:col-span-2")}>
      <div className={cn(THUMB_GRID, "sm:grid-rows-[auto_auto_1fr]")}>
        <Thumb alert={latest} lead={lead} className="col-start-1 row-start-1 @max-[15rem]:hidden sm:row-span-3" />
        <div className={cn(BESIDE_THUMB, "flex flex-col items-start gap-1 @max-[15rem]:col-span-full")}>
          <p className="leading-snug font-semibold">
            <Link href="/alertas" className={linkClass}>
              {unit.items.length} apps nuevas en {unit.source}
            </Link>
          </p>
          {unit.todayCount > 0 && <TodayMark />}
        </div>
        <p className={cn(UNDER_THUMB, "text-xs wrap-anywhere text-muted-foreground sm:@min-[15rem]:col-start-2")}>
          La última:{" "}
          <a href={latest.url} rel="noopener noreferrer" className={linkClass}>
            {latest.title}
          </a>{" "}
          · {unit.source} · <time dateTime={latest.publishedAt}>{formatAge(latest.publishedAt, now)}</time>
        </p>
        <AlertSummary text={alertSummary(latest)} className={cn(UNDER_THUMB, "sm:@min-[15rem]:col-start-2")} />
      </div>
    </StaggerItem>
  );
}

/**
 * The first alerts of the home page, grouped and compact (SPEC026 / D8). Older versions are read in `/alertas`.
 * With an odd number, the first one takes the whole row from `md`, so the two columns leave no hole.
 */
export function HomeAlerts({ units, now }: { units: AlertUnit[]; now: Date }) {
  return (
    <Stagger key={listKey(units)} as="ul" className="grid grid-cols-1 gap-x-4 gap-y-1 md:grid-cols-2">
      {units.map((unit, i) => {
        const lead = i === 0 && units.length % 2 === 1;
        return unit.kind === "apps" ? (
          <HomeApps key={unit.id} unit={unit} now={now} lead={lead} />
        ) : (
          <StaggerItem as="li" key={unit.id} className={cn(rowClass(unit), lead && "md:col-span-2")}>
            <RowBody unit={unit} now={now} lead={lead} />
            {unit.kind === "releases" && (
              <p className={cn(
                "pt-1 text-[0.8125rem] font-semibold text-action @min-[15rem]:sm:pl-25",
                lead && hasVideoThumb(unit.items[0]) && "@min-[15rem]:md:pl-59",
              )}>
                <Link href="/alertas" className={linkClass}>
                  {/* One child: as separate flex items the text would break into columns. */}
                  <span>
                    {olderVersionsLabel(unit.items.length - 1)}
                    <span className="sr-only"> de {unit.source}</span>, en Alertas
                  </span>
                </Link>
              </p>
            )}
          </StaggerItem>
        );
      })}
    </Stagger>
  );
}
