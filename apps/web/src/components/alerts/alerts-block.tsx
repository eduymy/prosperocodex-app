import { io } from "next/cache";
import Link from "next/link";
import { buildAlerts, HOME_LIMIT } from "@/lib/alerts";
import { getAlertsData } from "@/lib/get-alerts";
import { AlertItem } from "./alert-item";
import { AlertsStatus } from "./alerts-status";

/** SPEC005 / RF12 — "Alertas activas" block of the dashboard: the 5 best by alert_score. */
export async function AlertsBlock() {
  const data = await getAlertsData();
  await io(); // ages are computed per request, not baked into the shell
  const now = new Date();

  if (!data.ok) {
    return (
      <p role="status" className="text-sm text-neutral-600 dark:text-neutral-300">
        Las alertas no están disponibles ahora mismo.
      </p>
    );
  }

  const alerts = buildAlerts(data.rows);
  return (
    <div className="flex flex-col gap-2">
      {alerts.length > 0 && (
        <ul className="flex flex-col">
          {alerts.slice(0, HOME_LIMIT).map((a) => (
            <AlertItem key={a.url + a.type} alert={a} now={now} />
          ))}
        </ul>
      )}
      <AlertsStatus count={alerts.length} ttlDays={data.ttlDays} lastBuildAt={data.lastBuildAt} now={now} />
      {alerts.length > 0 && (
        <Link href="/alertas" className="text-sm underline underline-offset-4">
          Ver todas ({alerts.length}) →
        </Link>
      )}
    </div>
  );
}
