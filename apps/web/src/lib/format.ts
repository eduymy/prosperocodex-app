/** Date formatting shared by the public pages and the admin panel (pure). */

const dateTime = new Intl.DateTimeFormat("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" });

const dateOnly = new Intl.DateTimeFormat("es-ES", { dateStyle: "short", timeZone: "UTC" });

/** Date-only value ("2026-12-16", no time zone shift) in the same style as `formatDateTime`. */
export const formatDate = (value: string | null) => (value ? dateOnly.format(new Date(`${value.slice(0, 10)}T00:00:00Z`)) : "—");

export const formatDateTime = (value: string | null) => (value ? dateTime.format(new Date(value)) : "—");
