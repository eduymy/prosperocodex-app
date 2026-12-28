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
 * without position nor score bar (SPEC003 / RF4).
 */
export function AppRow({ app, position, trendWindowDays, now, activity, categoryLabel }: Props) {
  const trend = formatTrend(app.stars_delta, trendWindowDays);
  const name = app.full_name.split("/")[1] ?? app.full_name;
  const owner = app.full_name.split("/")[0];

  return (
    <HoverLift lift={2} className="rounded-lg border bg-card text-card-foreground">
      <div className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 p-4 lg:grid-cols-[2.5rem_minmax(0,1fr)_9rem_10rem_6rem_11rem] lg:items-center">
        <span className="row-span-5 font-mono text-lg tabular-nums text-muted-foreground lg:row-span-1">
          {position !== undefined ? `#${position}` : ""}
        </span>

        <div className="flex min-w-0 items-start gap-3">
          <AppImage
            compact
            name={name}
            category={app.category}
            repo={app.full_name}
            imageUrl={app.image_url}
            url={app.html_url}
            aspect="1 / 1"
            className="size-10 shrink-0 rounded-md border"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <a
                href={app.html_url ?? `https://github.com/${app.full_name}`}
                className="rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                {name}
              </a>
              <span className="text-xs text-muted-foreground">{owner}</span>
            </div>
            <div className="mt-1 flex flex-wrap gap-2">
              <Badge variant="secondary">{categoryLabel}</Badge>
              {app.archived && (
                <Badge className={cn(TONE_CLASSES.warning)}>
                  <Archive aria-hidden />
                  Archivado
                </Badge>
              )}
            </div>
          </div>
        </div>

        <div className="col-start-2 lg:col-start-auto">
          {!app.archived && <ScoreBar score={app.score} />}
        </div>

        <dl className="col-start-2 flex gap-4 text-sm lg:col-start-auto">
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

        <div className="col-start-2 lg:col-start-auto">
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

        <div className="col-start-2 text-sm lg:col-start-auto">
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
    </HoverLift>
  );
}
