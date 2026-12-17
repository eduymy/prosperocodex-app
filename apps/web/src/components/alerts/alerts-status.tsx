import { AlertTriangle } from "lucide-react";
import { emptyMessage, formatAge, isStale, STALE_MESSAGE } from "@/lib/alerts";

type Props = { count: number; ttlDays: number; lastBuildAt: string | null; now: Date };

/** Empty message with the last successful build, and the "may be late" warning (RF12). */
export function AlertsStatus({ count, ttlDays, lastBuildAt, now }: Props) {
  return (
    <>
      {count === 0 && (
        <p className="text-sm text-muted-foreground">
          {emptyMessage(ttlDays)}
          {lastBuildAt && (
            <>
              {" "}
              Última revisión <time dateTime={lastBuildAt}>{formatAge(lastBuildAt, now)}</time>.
            </>
          )}
        </p>
      )}
      {isStale(lastBuildAt, now) && (
        <p
          role="status"
          className="flex w-fit items-center gap-2 rounded-lg bg-warning px-3 py-2 text-xs font-medium text-warning-foreground"
        >
          <AlertTriangle aria-hidden className="size-4 shrink-0" />
          {STALE_MESSAGE}
        </p>
      )}
    </>
  );
}
