/** Small formatting helpers of the admin panel (pure). */

const dateTime = new Intl.DateTimeFormat("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" });

export const formatDateTime = (value: string | null) => (value ? dateTime.format(new Date(value)) : "—");

/** "2 min 5 s", "45 s" or "—" while running. */
export function formatDuration(start: string, end: string | null): string {
  if (!end) return "—";
  const s = Math.max(0, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 1000));
  return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`;
}

/** Fields that changed between two audit snapshots (RF18). */
export function auditDiff(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): { field: string; before: string; after: string }[] {
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].sort();
  const show = (v: unknown) => (v === undefined ? "—" : v === null ? "null" : typeof v === "string" ? v : JSON.stringify(v));
  return keys
    .filter((k) => JSON.stringify(before?.[k]) !== JSON.stringify(after?.[k]))
    .map((k) => ({ field: k, before: show(before?.[k]), after: show(after?.[k]) }));
}

/** Pagination window: page from `?pagina=` (1-based), clamped. */
export function pageOf(param: string | string[] | undefined, size = 50): { page: number; from: number; to: number } {
  const raw = Number(Array.isArray(param) ? param[0] : param);
  const page = Number.isInteger(raw) && raw > 0 ? raw : 1;
  return { page, from: (page - 1) * size, to: page * size - 1 };
}

export const ACTIONS_URL = "https://github.com/eduymy/prosperocodex-app/actions";
