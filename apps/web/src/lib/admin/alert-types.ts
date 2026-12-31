/** SPEC033 / RF3 — Pure logic of the alert types of the panel: identifier, order and what deleting one means. */

/** Same limit as the CHECK of `alert_types.type`. */
export const ALERT_TYPE_ID_MAX = 40;

/** The identifier of a new type, from its name. Empty when the name has no letter or digit to use. */
export const alertTypeId = (label: string): string =>
  label
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, ALERT_TYPE_ID_MAX)
    .replace(/-$/, "");

/** The type, other than `own`, that already has this name: capitals, accents and extra spaces make no difference. */
export function typeWithName<T extends { type: string; label: string }>(types: readonly T[], label: string, own?: string): T | undefined {
  const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
  return types.find((t) => t.type !== own && plain(t.label) === plain(label));
}

/** RF2: the order in which types win. Lower priority first, then higher weight, then the identifier. */
export function sortAlertTypes<T extends { type: string; priority: number; weight: number }>(types: readonly T[]): T[] {
  // By code point, as the ingest compares them: not `localeCompare`.
  const byId = (a: T, b: T) => (a.type < b.type ? -1 : a.type > b.type ? 1 : 0);
  return [...types].sort((a, b) => a.priority - b.priority || b.weight - a.weight || byId(a, b));
}

/** RF3: what is said before deleting a type, with its active alerts (the hidden ones among them). */
export function deleteTypeWarning(alerts: readonly { hidden: boolean }[]): string {
  const total = alerts.length;
  if (total === 0) return "Ahora no tiene alertas activas. No se puede deshacer.";
  const hidden = alerts.filter((a) => a.hidden).length;
  const count = `Tiene ${total} ${total === 1 ? "alerta activa" : "alertas activas"}${hidden ? ` (${hidden} ${hidden === 1 ? "oculta" : "ocultas"})` : ""}.`;
  const gone =
    total === 1
      ? "Deja de verse hasta la siguiente ingesta, que la clasifica con los demás tipos."
      : "Dejan de verse hasta la siguiente ingesta, que las clasifica con los demás tipos.";
  return `${count} ${gone} Las ocultas siguen ocultas. No se puede deshacer.`;
}
