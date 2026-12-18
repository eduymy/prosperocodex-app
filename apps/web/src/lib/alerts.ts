import { firmwarePath } from "./radar";

/** The 8 alert types (CHECK of `alert_types.type`). Labels come from the database. */
export const ALERT_TYPES = [
  "warning",
  "firmware",
  "patch",
  "exploit",
  "dns",
  "new_app",
  "release",
  "video",
] as const;
export type AlertType = (typeof ALERT_TYPES)[number];
export type AlertOrigin = "github" | "catalog" | "youtube" | "radar";

/** A row of the `active_alerts` view. */
export type AlertRow = {
  type: AlertType;
  label: string;
  origin: AlertOrigin;
  title: string;
  source_name: string;
  source_url: string;
  published_at: string;
  expires_at: string;
  alert_score: number | string;
  firmware_min: number | string | null;
  firmware_max: number | string | null;
  /** Public icon of the catalog app behind the alert (`catalog_apps.image_url`, SPEC013 / D9); null for the rest. */
  image_url?: string | null;
};

export const ALERT_COLUMNS =
  "type, label, origin, title, source_name, source_url, published_at, expires_at, alert_score, firmware_min, firmware_max, image_url";

export type Alert = {
  type: AlertType;
  label: string;
  origin: AlertOrigin;
  title: string;
  source: string;
  url: string;
  publishedAt: string;
  expiresAt: string;
  alertScore: number;
  firmwareMin: number | null;
  firmwareMax: number | null;
  imageUrl: string | null;
};

/** Hours after which the last alerts-build run is considered late (RF12). */
export const STALE_AFTER_HOURS = 3;
/** Number of alerts in the dashboard block (RF12). */
export const HOME_LIMIT = 5;

const toNumber = (v: number | string | null): number | null => (v === null ? null : Number(v));

export function isAlertType(value: unknown): value is AlertType {
  return typeof value === "string" && (ALERT_TYPES as readonly string[]).includes(value);
}

/** `?type=` / `?tipo=`: null when absent, "invalid" when unknown. */
export function parseAlertType(param: string | string[] | null | undefined): AlertType | null | "invalid" {
  const value = Array.isArray(param) ? param[0] : param;
  if (value === undefined || value === null || value === "") return null;
  return isAlertType(value) ? value : "invalid";
}

/** Rows → alerts, best `alertScore` first (ties: newest first), optionally filtered by type. */
export function buildAlerts(rows: AlertRow[], type: AlertType | null = null): Alert[] {
  return rows
    .filter((r) => type === null || r.type === type)
    .map((r) => ({
      type: r.type,
      label: r.label,
      origin: r.origin,
      title: r.title,
      source: r.source_name,
      url: r.source_url,
      publishedAt: r.published_at,
      expiresAt: r.expires_at,
      alertScore: Number(r.alert_score),
      firmwareMin: toNumber(r.firmware_min),
      firmwareMax: toNumber(r.firmware_max),
      imageUrl: r.image_url ?? null,
    }))
    .sort((a, b) => b.alertScore - a.alertScore || b.publishedAt.localeCompare(a.publishedAt));
}

/** Types present in the alerts, in the canonical order, with their label (for the filter). */
export function presentTypes(alerts: Alert[]): { type: AlertType; label: string }[] {
  const labels = new Map(alerts.map((a) => [a.type, a.label]));
  return ALERT_TYPES.filter((t) => labels.has(t)).map((t) => ({ type: t, label: labels.get(t)! }));
}

/** "hace 3 horas" for an alert: hours (or minutes) until a day, then days. */
export function formatAge(date: string, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(date).getTime()) / 60_000));
  if (minutes < 1) return "hace un momento";
  if (minutes < 60) return minutes === 1 ? "hace 1 minuto" : `hace ${minutes} minutos`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "hace 1 hora" : `hace ${hours} horas`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "hace 1 día" : `hace ${days} días`;
}

/** True when there is no successful alerts-build run or it is older than STALE_AFTER_HOURS. */
export function isStale(lastBuildAt: string | null, now: Date = new Date()): boolean {
  if (lastBuildAt === null) return true;
  return now.getTime() - new Date(lastBuildAt).getTime() > STALE_AFTER_HOURS * 3600_000;
}

/** "14.42", "4.03–13.60" or "13.60 en adelante"; null without firmware. */
export function alertFirmware(a: Pick<Alert, "firmwareMin" | "firmwareMax">): { text: string; href: string } | null {
  const { firmwareMin: min, firmwareMax: max } = a;
  if (min === null && max === null) return null;
  const fmt = (v: number) => v.toFixed(2);
  const link = fmt(max ?? min!);
  let text: string;
  if (min === null) text = `hasta ${fmt(max!)}`;
  else if (max === null) text = `${fmt(min)} en adelante`;
  else if (min === max) text = fmt(min);
  else text = `${fmt(min)}–${fmt(max)}`;
  return { text, href: firmwarePath(link) };
}

export const emptyMessage = (ttlDays: number) => `Sin alertas en los últimos ${ttlDays} días.`;
export const STALE_MESSAGE = "Las alertas pueden no estar al día.";
