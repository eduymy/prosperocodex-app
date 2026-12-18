import { buildAlerts, parseAlertType, type Alert } from "./alerts";
import type { AlertsData } from "./get-alerts";

/** The API item: the web-only `imageUrl` stays out so the RF13 contract does not change. */
export type ApiAlert = Omit<Alert, "imageUrl">;

export type AlertsResponse =
  | { status: 200; body: { generatedAt: string; lastBuildAt: string | null; items: ApiAlert[] } }
  | { status: 400 | 503; body: { error: string } };

function toApiAlert(alert: Alert): ApiAlert {
  const item: Partial<Alert> = { ...alert };
  delete item.imageUrl;
  return item as ApiAlert;
}

/** SPEC005 / RF13 — Contract of GET /api/alerts, independent of Next for unit tests. */
export async function alertsResponse(
  typeParam: string | null,
  load: () => Promise<AlertsData>,
  now: Date = new Date(),
): Promise<AlertsResponse> {
  const type = parseAlertType(typeParam);
  if (type === "invalid") return { status: 400, body: { error: "tipo de alerta no válido" } };

  const data = await load();
  if (!data.ok) return { status: 503, body: { error: "alertas no disponibles" } };

  return {
    status: 200,
    body: {
      generatedAt: now.toISOString(),
      lastBuildAt: data.lastBuildAt,
      items: buildAlerts(data.rows, type).map(toApiAlert),
    },
  };
}
