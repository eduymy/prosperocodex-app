import { io } from "next/cache";
import Link from "next/link";
import { AlertGrid } from "@/components/alerts/alert-grid";
import { AlertsStatus } from "@/components/alerts/alerts-status";
import { RankingList } from "@/components/ranking/ranking-list";
import { buildAlerts } from "@/lib/alerts";
import { getActivityTrends } from "@/lib/get-activity-trend";
import { getAlertsData } from "@/lib/get-alerts";
import { getCategories } from "@/lib/get-categories";
import { getRankingRows } from "@/lib/get-ranking";
import { categoryMap } from "@/lib/categories";
import { buildRanking } from "@/lib/ranking";

/** Previews shown on the home page: 3 alerts and the top 3. Each is its own async block, inside its own `Suspense`. */
export const PREVIEW_LIMIT = 3;

export const SEARCH_EXAMPLES = [
  "etaHEN",
  "kstuff",
  "exploit para firmware 10.01",
] as const;

export function SearchExamples() {
  return (
    <ul aria-label="Consultas de ejemplo" className="flex flex-wrap gap-2">
      {SEARCH_EXAMPLES.map((q) => (
        <li key={q}>
          <Link
            href={`/buscar?q=${encodeURIComponent(q)}`}
            className="inline-flex min-h-8 items-center rounded-full border border-input px-3 text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {q}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export async function AlertsPreview() {
  const data = await getAlertsData();
  await io(); // ages are computed per request, not baked into the shell
  const now = new Date();
  if (!data.ok) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Las alertas no están disponibles ahora mismo.
      </p>
    );
  }
  const alerts = buildAlerts(data.rows);
  return (
    <div className="flex flex-col gap-3">
      <AlertsStatus count={alerts.length} ttlDays={data.ttlDays} lastBuildAt={data.lastBuildAt} now={now} />
      {alerts.length > 0 && <AlertGrid alerts={alerts.slice(0, PREVIEW_LIMIT)} now={now} compact />}
    </div>
  );
}

export async function RankingPreview() {
  const [result, categories] = await Promise.all([getRankingRows(), getCategories()]);
  await io();
  const now = new Date();
  if (!result.ok) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        El ranking no está disponible ahora mismo.
      </p>
    );
  }
  if (result.rows.length === 0) {
    return <p className="text-sm text-muted-foreground">Todavía no hay datos de GitHub.</p>;
  }
  const ranking = buildRanking(result.rows, null);
  // Same query as `/ranking`, so both pages share the cached trends.
  const activity = await getActivityTrends(result.rows.map((r) => r.full_name).sort(), result.trendWindowDays);
  return (
    <RankingList
      items={ranking.items.slice(0, PREVIEW_LIMIT)}
      trendWindowDays={result.trendWindowDays}
      now={now}
      trends={activity.ok ? activity.trends : {}}
      categories={categories.ok ? categoryMap(categories.categories) : null}
    />
  );
}
