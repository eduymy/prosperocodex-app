import { emptyMessage, formatAge, REFRESH_MESSAGE } from "@/lib/alerts";

type Props = { count: number; ttlDays: number; lastBuildAt: string | null; now: Date };

/** How often alerts are checked and when the last successful build ran, after the empty message if there are none (RF12). */
export function AlertsStatus({ count, ttlDays, lastBuildAt, now }: Props) {
  return (
    <p className={count === 0 ? "text-sm text-muted-foreground" : "text-xs text-muted-foreground"}>
      {count === 0 && `${emptyMessage(ttlDays)} `}
      {REFRESH_MESSAGE}
      {lastBuildAt && (
        <>
          {" "}
          Última revisión <time dateTime={lastBuildAt}>{formatAge(lastBuildAt, now)}</time>.
        </>
      )}
    </p>
  );
}
