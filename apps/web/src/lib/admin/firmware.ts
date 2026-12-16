/** SPEC011 — Pure helpers of the firmware section of the panel. */
import { format } from "../firmware";

const madrid = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" });

/** Today as YYYY-MM-DD in Europe/Madrid. */
export const todayMadrid = (now: Date = new Date()) => madrid.format(now);

/** `date` minus `days`, both as YYYY-MM-DD. */
export function minusDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
}

/** An entry is stale when it was verified before today − staleAfterDays. */
export const isStale = (verifiedAt: string, today: string, staleAfterDays: number) => verifiedAt < minusDays(today, staleAfterDays);

/** "13.60", "7.00 – 13.60" or "13.60 en adelante" (null max). */
export function formatRange(min: number | null, max: number | null): string {
  if (min === null && max === null) return "sin rango";
  if (min === null) return `hasta ${format(max as number)}`;
  if (max === null) return `${format(min)} en adelante`;
  return min === max ? format(min) : `${format(min)} – ${format(max)}`;
}

/** URL of the "Aplicar" link: opens the entry form filled with the signal (RF5). Min/max are sent only when known; an empty `max` means "en adelante". */
export function applyHref(signal: { entry_id: string; firmware_min: number | null; firmware_max: number | null; source_url: string }): string {
  const params = new URLSearchParams({ editar: signal.entry_id });
  if (signal.firmware_min !== null) params.set("min", format(signal.firmware_min));
  params.set("max", signal.firmware_max === null ? "" : format(signal.firmware_max));
  params.set("fuente", signal.source_url);
  return `/admin/firmware?${params.toString()}#editar`;
}
