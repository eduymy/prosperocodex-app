import { Archive } from "lucide-react";
import { AppImage } from "@/components/app-image";
import { HoverLift } from "@/components/motion/hover-lift";
import { Badge } from "@/components/ui/badge";
import { TONE_CLASSES } from "@/components/status-badge";
import { NO_TREND_TEXT, type ActivityTrend } from "@/lib/activity-trend";
import {
  formatNumber,
  formatRelative,
  formatTrend,
  type RankingRow,
} from "@/lib/ranking";
import { cn } from "@/lib/utils";
import { ActivitySparkline } from "./activity-sparkline";
import { ScoreBar } from "./score-bar";

// Same 20px height on one line; a label wider than the row wraps inside the badge.
const WRAPPING_BADGE = "h-auto min-h-5 max-w-full shrink rounded-[0.625rem] py-px whitespace-normal";

type Props = {
  app: RankingRow;
  position?: number;
  trendWindowDays: number;
  now: Date;
  /** Label of the app's category (also for a disabled one). */
  categoryLabel: string;
  /** Snapshot series of the window; `null`/`undefined` → "Sin datos suficientes de tendencia". */
  activity?: ActivityTrend | null;
};

/**
 * One app, as the content of a list item (see `RankingList`): a card on mobile, a table-like grid row from `lg` up.
 * Lifts on hover (`HoverLift`) and shows a 40 px image (SPEC013 / D3). Archived apps are rendered
 * without position nor score bar (SPEC003 / RF4). A row narrower than 13rem (large text on a phone, SPEC022 / D8)
 * stacks in one column, and long names, badges and tags wrap instead of overflowing.
 */
export function AppRow({ app, position, trendWindowDays, now, activity, categoryLabel }: Props) {
  const trend = formatTrend(app.stars_delta, trendWindowDays);
  const name = app.full_name.split("/")[1] ?? app.full_name;
  const owner = app.full_name.split("/")[0];

  return (
    <HoverLift lift={2} className="@container rounded-lg border bg-card text-card-foreground">
      <div className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 p-3 lg:p-4 @max-[16rem]:grid-cols-[1.75rem_minmax(0,1fr)] @max-[16rem]:gap-x-2 lg:grid-cols-[2.5rem_minmax(0,1fr)_9rem_10rem_6rem_11rem] lg:items-center @max-[13rem]:flex @max-[13rem]:flex-col">
        <span className="row-span-3 font-mono text-lg tabular-nums text-muted-foreground lg:row-span-1">
          {position !== undefined ? `#${position}` : ""}
        </span>

        <div className="flex min-w-0 flex-wrap items-start gap-3 @max-[16rem]:gap-2">
          <AppImage
            compact
            name={name}
            category={app.category}
            repo={app.full_name}
            imageUrl={app.image_url}
            url={app.html_url}
            aspect="1 / 1"
            className="size-10 shrink-0 rounded-md border @max-[16rem]:size-8"
          />
          <div className="max-w-full flex-1 wrap-break-word">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <a
                href={app.html_url ?? `https://github.com/${app.full_name}`}
                className="max-w-full rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                {name}
              </a>
              <span className="text-xs text-muted-foreground">{owner}</span>
              <Badge variant="secondary" className={WRAPPING_BADGE}>
                {categoryLabel}
              </Badge>
              {app.archived && (
                <Badge className={cn(TONE_CLASSES.warning, WRAPPING_BADGE)}>
                  <Archive aria-hidden />
                  Archivado
                </Badge>
              )}
            </div>
          </div>
        </div>

        <div className="col-start-2 flex flex-wrap items-center gap-x-4 gap-y-1 lg:contents">
        {/* Empty for an archived app: only a cell of the wide grid. */}
        <div className={app.archived ? "max-lg:hidden" : "max-w-full min-w-0"}>
          {!app.archived && <ScoreBar score={app.score} />}
        </div>

        <dl className="flex flex-wrap gap-x-4 text-sm">
          <div>
            <dt className="sr-only">Estrellas</dt>
            <dd className="tabular-nums">★ {formatNumber(app.stars)}</dd>
          </div>
          <div>
            <dt className="sr-only">Commits en 30 días</dt>
            <dd className="tabular-nums" title="Commits en los últimos 30 días">
              {formatNumber(app.commits_30d)} commits
            </dd>
          </div>
        </dl>
        </div>

        <div className="col-start-2 flex flex-wrap items-center gap-x-4 gap-y-1 lg:contents">
        <div className={activity ? undefined : "max-lg:sr-only"}>
          {activity ? (
            <>
              <ActivitySparkline trend={activity} />
              <p aria-hidden="true" className="text-xs tabular-nums text-muted-foreground">
                {activity.metric === "stars"
                  ? `★ en ${trendWindowDays} d`
                  : `commits ${formatNumber(activity.start)} → ${formatNumber(activity.end)}`}
              </p>
              <p className="sr-only">{activity.text}</p>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">{NO_TREND_TEXT}</p>
          )}
        </div>

        <div className="min-w-0 flex-1 basis-28 text-sm wrap-anywhere">
          {app.latest_release_at ? (
            <p>
              <span className="font-mono">{app.latest_release_tag}</span>{" "}
              <span className="text-muted-foreground">{formatRelative(app.latest_release_at, now)}</span>
            </p>
          ) : (
            <p className="text-muted-foreground">
              sin releases
              {app.recency_source === "commit" && (
                <span className="block text-xs">recencia por el último commit</span>
              )}
            </p>
          )}
          {trend && (
            <p className={app.stars_delta! > 0 ? "text-success-foreground" : "text-destructive"}>{trend}</p>
          )}
        </div>
        </div>
      </div>
    </HoverLift>
  );
}
