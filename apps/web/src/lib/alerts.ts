import { firmwarePath } from "./radar";

/** Key of `alert_types.type`. The types are created in the panel (SPEC033), so the web holds no list of them. */
export type AlertType = string;
export type AlertOrigin = "github" | "catalog" | "youtube" | "radar";
export type SummaryOrigin = "manual" | "ai";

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
  /** Icon and tone keys of the type (SPEC033), translated by `alert-type-icons`. */
  icon?: string | null;
  tone?: string | null;
  /** What the alert is (SPEC035): the hand-written sentence or, without one, the automatic one. */
  summary?: string | null;
  summary_origin?: SummaryOrigin | null;
  /** Original description of the repo or the app, third-party text; null for videos and radar alerts. */
  description?: string | null;
};

/** A row of `alert_types`. */
export type AlertTypeRow = {
  type: AlertType;
  label: string;
  priority: number;
  weight: number | string;
  icon: string;
  tone: string;
  enabled: boolean;
};

export const ALERT_TYPE_COLUMNS = "type, label, priority, weight, icon, tone, enabled";

export const ALERT_COLUMNS =
  "type, label, origin, title, source_name, source_url, published_at, expires_at, alert_score, firmware_min, firmware_max, image_url, icon, tone, summary, summary_origin, description";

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
  icon: string | null;
  tone: string | null;
  summary: string | null;
  summaryOrigin: SummaryOrigin | null;
  description: string | null;
};

/** Number of alerts in the dashboard block (RF12). */
export const HOME_LIMIT = 5;

const toNumber = (v: number | string | null): number | null => (v === null ? null : Number(v));

/**
 * The types the web offers, in the order of the filters: `priority`, then the heaviest, then the key (by code point, as the ingest).
 * `anon` also reads the disabled ones, which are left out here.
 */
export function enabledTypes(rows: AlertTypeRow[]): AlertTypeRow[] {
  return rows
    .filter((t) => t.enabled)
    .sort((a, b) => a.priority - b.priority || Number(b.weight) - Number(a.weight) || (a.type < b.type ? -1 : 1));
}

/** `?type=` / `?tipo=`: null when absent, "invalid" when it is not one of the `types` (the enabled ones). */
export function parseAlertType(
  param: string | string[] | null | undefined,
  types: readonly Pick<AlertTypeRow, "type">[],
): AlertType | null | "invalid" {
  const value = Array.isArray(param) ? param[0] : param;
  if (value === undefined || value === null || value === "") return null;
  return types.some((t) => t.type === value) ? value : "invalid";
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
      icon: r.icon ?? null,
      tone: r.tone ?? null,
      summary: r.summary ?? null,
      summaryOrigin: r.summary_origin ?? null,
      description: r.description ?? null,
    }))
    .sort((a, b) => b.alertScore - a.alertScore || b.publishedAt.localeCompare(a.publishedAt));
}

/** Types present in the alerts, in the order of `types` (see `enabledTypes`), for the filter. */
export function presentTypes(alerts: Alert[], types: readonly AlertTypeRow[]): AlertTypeRow[] {
  const present = new Set(alerts.map((a) => a.type));
  return types.filter((t) => present.has(t.type));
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
/** Supabase launches `ingest-alerts` every hour, checked over 24 h (SPEC024 / CA5). */
export const REFRESH_MESSAGE = "Las alertas se revisan cada hora.";
