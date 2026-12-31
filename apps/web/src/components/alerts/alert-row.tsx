import {
  AlertSummary,
  BESIDE_THUMB,
  FeaturedMark,
  StretchedTitle,
  Thumb,
  THUMB_GRID,
  TodayMark,
  UNDER_THUMB,
  UnitBadges,
  When,
} from "@/components/alerts/alert-parts";
import { OlderVersions } from "@/components/alerts/older-versions";
import { StaggerItem } from "@/components/motion/reveal";
import type { CardUnit } from "@/lib/alerts-groups";
import { unitSummary } from "@/lib/alerts-summary";
import { cn } from "@/lib/utils";

/** Stacked edges under a group, so it reads as more than one alert. */
const STACK =
  "mb-3 bg-card shadow-[0_0_0_1px_var(--field-line),0_5px_0_-1px_var(--card),0_5px_0_0_var(--field-line),0_10px_0_-2px_var(--card),0_10px_0_-1px_var(--field-line)]";

/** The visible part of a row: thumbnail, title (the source link), badges, source, age and firmware. */
export function RowBody({ unit, now, lead, featured }: { unit: CardUnit; now: Date; lead?: boolean; featured?: boolean }) {
  const [alert] = unit.items;
  return (
    <div className={cn(THUMB_GRID, "relative rounded-xl sm:grid-rows-[auto_auto_1fr]")}>
      {/* With the text enlarged there is no room for both: the thumbnail is decorative and goes. */}
      <Thumb alert={alert} lead={lead} className="col-start-1 row-start-1 @max-[15rem]:hidden sm:row-span-3" />
      <StretchedTitle alert={alert} className={cn(BESIDE_THUMB, "wrap-anywhere @max-[15rem]:col-span-full [&_a]:focus-visible:after:outline-offset-2", lead && "md:text-lg")} />
      <AlertSummary text={unitSummary(unit)} className={cn(UNDER_THUMB, "sm:@min-[15rem]:col-start-2")} />
      <div className={cn(UNDER_THUMB, "flex flex-col items-start gap-1 sm:@min-[15rem]:col-start-2")}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {unit.todayCount > 0 && <TodayMark />}
          {featured && <FeaturedMark />}
          <UnitBadges unit={unit} />
          <span className="text-xs wrap-anywhere text-muted-foreground">{alert.source}</span>
        </div>
        <When alert={alert} now={now} className="text-xs text-muted-foreground" />
      </div>
    </div>
  );
}

/** Frame of a row: risk warnings have their own border, and a group of releases its stacked edges. */
export function rowClass(unit: CardUnit) {
  const risk = unit.kind === "releases" ? unit.riskCount > 0 : unit.items[0].type === "warning";
  return cn(
    "@container min-w-0 self-start rounded-2xl p-2",
    unit.kind === "releases" ? STACK : "hover:bg-field-tint",
    risk && "inset-ring inset-ring-destructive/60",
  );
}

export function AlertRow({ unit, now, featured }: { unit: CardUnit; now: Date; featured?: boolean }) {
  return (
    <StaggerItem as="li" className={rowClass(unit)}>
      <RowBody unit={unit} now={now} featured={featured} />
      {unit.kind === "releases" && <OlderVersions unit={unit} now={now} className="pt-1 @min-[15rem]:sm:pl-25" />}
    </StaggerItem>
  );
}
