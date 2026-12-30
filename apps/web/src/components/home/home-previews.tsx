import { io } from "next/cache";
import { HomeAlerts } from "@/components/alerts/home-alerts";
import { AlertsStatus } from "@/components/alerts/alerts-status";
import { RankingList } from "@/components/ranking/ranking-list";
import { buildAlerts } from "@/lib/alerts";
import { homeUnits } from "@/lib/alerts-groups";
import { getActivityTrends } from "@/lib/get-activity-trend";
import { getAlertsData } from "@/lib/get-alerts";
import { getCategories } from "@/lib/get-categories";
import { getRankingRows } from "@/lib/get-ranking";
import { categoryMap } from "@/lib/categories";
import { buildRanking } from "@/lib/ranking";

/** Previews shown on the home page: the first alerts (grouped) and the top 3. Each is its own async block, inside its own `Suspense`. */
export const PREVIEW_LIMIT = 3;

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
      {alerts.length > 0 && <HomeAlerts units={homeUnits(alerts, now)} now={now} />}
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
