import { Stagger, StaggerItem } from "@/components/motion/reveal";
import type { ActivityTrend } from "@/lib/activity-trend";
import type { RankingRow } from "@/lib/ranking";
import { AppRow } from "./app-row";

type Props = {
  items: (RankingRow & { position?: number })[];
  trendWindowDays: number;
  now: Date;
  /** Trend series by `full_name`. */
  trends: Record<string, ActivityTrend | undefined>;
  /** `ol` for a ranked list, `ul` for the archived ones. */
  ordered?: boolean;
};

/**
 * Staggered list of `AppRow`s (SPEC013). The only place that wraps a row in a list item, so the home
 * (top 3) and `/ranking` (full list) share it. Rows are visible in the server HTML: the entrance is decoration.
 */
export function RankingList({ items, trendWindowDays, now, trends, ordered = true }: Props) {
  return (
    <Stagger as={ordered ? "ol" : "ul"} interval={0.06} className="flex flex-col gap-2">
      {items.map((app) => (
        <StaggerItem as="li" key={app.full_name} className="list-none">
          <AppRow
            app={app}
            position={ordered ? app.position : undefined}
            trendWindowDays={trendWindowDays}
            now={now}
            activity={trends[app.full_name]}
          />
        </StaggerItem>
      ))}
    </Stagger>
  );
}
