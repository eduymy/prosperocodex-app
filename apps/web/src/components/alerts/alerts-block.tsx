import { io } from "next/cache";
import Link from "next/link";
import { buildAlerts, HOME_LIMIT } from "@/lib/alerts";
import { getAlertsData } from "@/lib/get-alerts";
import { AlertGrid } from "./alert-grid";
import { AlertsStatus } from "./alerts-status";

/** SPEC005 / RF12 — "Alertas activas" block of the dashboard: the 5 best by alert_score. */
export async function AlertsBlock() {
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
      {alerts.length > 0 && <AlertGrid alerts={alerts.slice(0, HOME_LIMIT)} now={now} compact />}
      {alerts.length > 0 && (
        <Link href="/alertas" className="w-fit rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Ver todas ({alerts.length}) →
        </Link>
      )}
    </div>
  );
}
