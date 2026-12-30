import { ChevronDown } from "lucide-react";
import { TodayMark, TypeBadge, When } from "@/components/alerts/alert-parts";
import { isToday, type ReleasesUnit } from "@/lib/alerts-groups";
import { cn } from "@/lib/utils";

export const olderVersionsLabel = (n: number) => (n === 1 ? "1 versión anterior" : `${n} versiones anteriores`);

/** The other releases of a group, in a native `<details>`. */
export function OlderVersions({ unit, now, className }: { unit: ReleasesUnit; now: Date; className?: string }) {
  const older = unit.items.slice(1);
  return (
    <details data-today={older.some((a) => isToday(a.publishedAt, now)) || undefined} className={cn("group/versions min-w-0", className)}>
      <summary className="flex min-h-8 w-fit cursor-pointer list-none items-center gap-1 rounded-full text-[0.8125rem] font-semibold text-action outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span>
          {olderVersionsLabel(older.length)}
          <span className="sr-only"> de {unit.source}</span>
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform group-open/versions:rotate-180" />
      </summary>
      <ul className="flex flex-col gap-2 pt-1">
        {older.map((a) => (
          <li key={a.url + a.type} className="flex min-w-0 flex-col items-start gap-0.5 border-l-2 border-field-line py-1 pl-2.5">
            <a
              href={a.url}
              rel="noopener noreferrer"
              className="inline-flex min-h-6 max-w-full items-center rounded-sm text-sm wrap-anywhere font-semibold outline-none hover:underline hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring"
            >
              {a.title}
            </a>
            <span className="flex flex-wrap items-center gap-1.5">
              {isToday(a.publishedAt, now) && <TodayMark />}
              <TypeBadge alert={a} />
            </span>
            <span className="text-xs wrap-anywhere text-muted-foreground">{a.source}</span>
            <When alert={a} now={now} className="text-xs text-muted-foreground" />
          </li>
        ))}
      </ul>
    </details>
  );
}
