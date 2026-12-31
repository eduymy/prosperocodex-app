/** SPEC035 / RF6 — The sentence of each alert in "Alertas activas" of the panel. Pure. */

export const SUMMARY_MAX = 140;

export const SUMMARY_KINDS = ["repo", "app", "video"] as const;
export type SummaryKind = (typeof SUMMARY_KINDS)[number];
export const isSummaryKind = (value: string): value is SummaryKind => (SUMMARY_KINDS as readonly string[]).includes(value);

export type SummaryRow = { kind: string; subject_key: string; ai_text: string | null; manual_text: string | null };
export type SubjectAlert = { dedupe_key: string; subject_kind: string | null; subject_key: string | null };

export type AlertSummary = {
  kind: SummaryKind;
  subjectKey: string;
  manual: string | null;
  ai: string | null;
  /** Active alerts with this same subject, this one included: they all show the same sentence. */
  shared: number;
};

/** A kind has no spaces, so two different subjects never share a key. */
const subjectId = (kind: string, key: string) => `${kind} ${key}`;

/**
 * The sentence of each alert, by `dedupe_key`: there is no foreign key, so both lists are crossed here. Alerts
 * without a subject (those of the radar, RF7) are not in the map. A repeated alert, from two pages of the
 * query that overlapped, counts once.
 */
export function summariesByAlert(alerts: readonly SubjectAlert[], rows: readonly SummaryRow[]): Map<string, AlertSummary> {
  const bySubject = new Map(rows.map((r) => [subjectId(r.kind, r.subject_key), r]));
  const unique = [...new Map(alerts.map((a) => [a.dedupe_key, a])).values()];
  const shared = new Map<string, number>();
  const withSubject = unique.flatMap(({ dedupe_key, subject_kind: kind, subject_key: key }) => {
    if (!kind || !key || !isSummaryKind(kind)) return [];
    const id = subjectId(kind, key);
    shared.set(id, (shared.get(id) ?? 0) + 1);
    return [{ dedupe_key, kind, key, id }];
  });
  return new Map(
    withSubject.map(({ dedupe_key, kind, key, id }) => {
      const row = bySubject.get(id);
      return [dedupe_key, { kind, subjectKey: key, manual: row?.manual_text ?? null, ai: row?.ai_text ?? null, shared: shared.get(id)! }];
    }),
  );
}

/** The sentence in force and where it comes from: the one written by hand always wins (D7). */
export function currentSummary({ manual, ai }: Pick<AlertSummary, "manual" | "ai">): { text: string; origin: "Escrita a mano" | "Automática" } | null {
  if (manual !== null) return { text: manual, origin: "Escrita a mano" };
  return ai !== null ? { text: ai, origin: "Automática" } : null;
}
