/** SPEC033 / RF8 — "Alertas activas" of the panel, one foldable block per day (Europe/Madrid). Pure. */
import { alertDay, dayKey, describeDay } from "../alerts-groups";

export type ActiveAlert = { dedupe_key: string; published_at: string; hidden: boolean };

export type ActiveDay<T> = {
  /** YYYY-MM-DD. */
  key: string;
  /** "Hoy", "Ayer" or "Domingo 27 de diciembre de 2026". */
  title: string;
  /** "3 alertas · 1 oculta". */
  summary: string;
  /** Open when the page is loaded. */
  open: boolean;
  /** Newest first. Never empty. */
  alerts: T[];
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const time = new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });

/** "09:05" in Madrid: the day is already in the title of the block. */
export const formatTime = (value: string) => time.format(new Date(value));

/**
 * Newest day first. The first one (today or, with nothing today, the latest) starts open, and so does the
 * day of `focus`, the alert just acted on with a plain form. Each key appears once, even if two pages of the
 * query overlapped.
 */
export function groupActiveAlerts<T extends ActiveAlert>(alerts: readonly T[], now: Date, focus?: string): ActiveDay<T>[] {
  const todayKey = dayKey(now);
  const unique = [...new Map(alerts.map((a) => [a.dedupe_key, a])).values()].sort(
    (a, b) => Date.parse(b.published_at) - Date.parse(a.published_at) || a.dedupe_key.localeCompare(b.dedupe_key),
  );
  const days = new Map<string, T[]>();
  for (const alert of unique) {
    const key = alertDay(alert.published_at, todayKey);
    const rows = days.get(key);
    if (rows) rows.push(alert);
    else days.set(key, [alert]);
  }
  return [...days]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, rows], i) => {
      const { label, fullDate, isToday, isYesterday } = describeDay(key, todayKey);
      return {
        key,
        title: isToday || isYesterday ? label : `${fullDate[0].toUpperCase()}${fullDate.slice(1)}`,
        summary: `${plural(rows.length, "alerta", "alertas")} · ${plural(rows.filter((a) => a.hidden).length, "oculta", "ocultas")}`,
        open: i === 0 || rows.some((a) => a.dedupe_key === focus),
        alerts: rows,
      };
    });
}
