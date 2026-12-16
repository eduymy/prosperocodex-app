import { emptyMessage, formatAge, isStale, STALE_MESSAGE } from "@/lib/alerts";

type Props = { count: number; ttlDays: number; lastBuildAt: string | null; now: Date };

/** Empty message with the last successful build, and the "may be late" warning (RF12). */
export function AlertsStatus({ count, ttlDays, lastBuildAt, now }: Props) {
  return (
    <>
      {count === 0 && (
        <p className="text-sm text-neutral-600 dark:text-neutral-300">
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
        <p role="status" className="text-xs font-medium text-amber-800 dark:text-amber-300">
          ⚠ {STALE_MESSAGE}
        </p>
      )}
    </>
  );
}
