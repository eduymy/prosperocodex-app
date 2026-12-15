import {
  CATEGORY_LABELS,
  formatNumber,
  formatRelative,
  formatTrend,
  type RankingRow,
} from "@/lib/ranking";
import { ScoreBar } from "./score-bar";

type Props = {
  app: RankingRow;
  position?: number;
  trendWindowDays: number;
  now: Date;
};

/**
 * One app: a card on mobile, a table-like grid row from `md` up. Archived apps are rendered
 * without position nor score bar (SPEC003 / RF4).
 */
export function AppRow({ app, position, trendWindowDays, now }: Props) {
  const trend = formatTrend(app.stars_delta, trendWindowDays);
  const name = app.full_name.split("/")[1] ?? app.full_name;
  const owner = app.full_name.split("/")[0];

  return (
    <li className="grid grid-cols-[2.5rem_1fr] gap-x-3 gap-y-2 border-b border-neutral-200 py-4 last:border-b-0 md:grid-cols-[2.5rem_minmax(0,1fr)_9rem_10rem_11rem] md:items-center dark:border-neutral-800">
      <span className="row-span-3 font-mono text-lg tabular-nums text-neutral-500 md:row-span-1 dark:text-neutral-400">
        {position !== undefined ? `#${position}` : ""}
      </span>

      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <a
            href={app.html_url ?? `https://github.com/${app.full_name}`}
            className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-sky-600"
          >
            {name}
          </a>
          <span className="text-xs text-neutral-500 dark:text-neutral-400">{owner}</span>
        </div>
        <div className="mt-1 flex flex-wrap gap-2 text-xs">
          <span className="rounded bg-neutral-100 px-1.5 py-0.5 dark:bg-neutral-800">
            {CATEGORY_LABELS[app.category] ?? app.category}
          </span>
          {app.archived && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
              Archivado
            </span>
          )}
        </div>
      </div>

      <div className="col-start-2 md:col-start-auto">
        {!app.archived && <ScoreBar score={app.score} />}
      </div>

      <dl className="col-start-2 flex gap-4 text-sm md:col-start-auto">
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

      <div className="col-start-2 text-sm md:col-start-auto">
        {app.latest_release_at ? (
          <p>
            <span className="font-mono">{app.latest_release_tag}</span>{" "}
            <span className="text-neutral-500 dark:text-neutral-400">
              {formatRelative(app.latest_release_at, now)}
            </span>
          </p>
        ) : (
          <p className="text-neutral-500 dark:text-neutral-400">
            sin releases
            {app.recency_source === "commit" && (
              <span className="block text-xs">recencia por el último commit</span>
            )}
          </p>
        )}
        {trend && (
          <p className={app.stars_delta! > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}>
            {trend}
          </p>
        )}
      </div>
    </li>
  );
}
