/** SPEC020 / RF6 — Pure helpers of the dismissal list of /admin/firmware: what was dismissed and where its source is. */
import { formatRange } from "./firmware";

/** Columns of `documents` the panel may read (column grants: a `select *` fails). */
export type DismissedDoc = {
  external_id: string;
  source_url: string;
  title: string | null;
  published_at: string | null;
  firmware_min: number | null;
  firmware_max: number | null;
};

export type SignalDismissalRow = { entry_id: string; source_url: string; reason: string; dismissed_at: string };

export type DetectedDismissalRow = {
  id: string;
  repo_full_name: string;
  document_id: string | null;
  reason: string;
  dismissed_at: string;
  documents: DismissedDoc | null;
};

export type DismissalItem = {
  key: string;
  /** Entry or repo name. */
  name: string;
  /** What was dismissed. */
  what: string;
  source: { href: string; label: string; publishedAt: string | null };
  reason: string;
  dismissedAt: string;
  /** Completes "Restaurar …" for screen readers: it tells the buttons apart. */
  restoreLabel: string;
  /** Hidden fields of the restore form. */
  fields: Record<string, string>;
};

/** Last segment of a URL (the tag of a release), to name a release without title. */
const lastSegment = (url: string) => {
  const last = url.split("/").filter(Boolean).pop() ?? url;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};

const declares = (doc: DismissedDoc | undefined) =>
  doc && (doc.firmware_min !== null || doc.firmware_max !== null) ? ` (declara ${formatRange(doc.firmware_min, doc.firmware_max)})` : "";

/** `names`: matrix entry id → name. `docs`: documents found by the URL of the dismissed releases. */
export function signalDismissalItems(
  rows: SignalDismissalRow[],
  names: ReadonlyMap<string, string>,
  docs: DismissedDoc[],
): DismissalItem[] {
  const byUrl = new Map(docs.map((d) => [d.source_url, d]));
  return rows.map((row) => {
    const doc = byUrl.get(row.source_url);
    const name = names.get(row.entry_id) ?? row.entry_id;
    const release = doc?.title ?? lastSegment(row.source_url);
    return {
      key: `${row.entry_id} ${row.source_url}`,
      name,
      what: `Señal de la release ${release}${declares(doc)}`,
      source: { href: row.source_url, label: "release", publishedAt: doc?.published_at ?? null },
      reason: row.reason,
      dismissedAt: row.dismissed_at,
      restoreLabel: `la señal ${release} de ${name}`,
      fields: { entry_id: row.entry_id, source_url: row.source_url },
    };
  });
}

export function detectedDismissalItems(rows: DetectedDismissalRow[]): DismissalItem[] {
  return rows.map((row) => {
    const doc = row.documents ?? undefined;
    const readme = doc?.external_id.endsWith(":readme") ?? false;
    const release = doc && !readme ? (doc.title ?? lastSegment(doc.source_url)) : null;
    let what: string;
    let short: string;
    if (row.document_id === null) {
      what = "Aviso de repo sin rango de firmware";
      short = "sin rango";
    } else if (!doc) {
      what = "Propuesta de un documento que ya no está disponible";
      short = "documento no disponible";
    } else if (readme) {
      what = `Rango del README${declares(doc)}`;
      short = "README";
    } else {
      what = `Rango de la release ${release}${declares(doc)}`;
      short = `release ${release}`;
    }
    return {
      key: row.id,
      name: row.repo_full_name,
      what,
      source: doc
        ? { href: doc.source_url, label: readme ? "README" : "release", publishedAt: doc.published_at }
        : { href: `https://github.com/${row.repo_full_name}`, label: "repositorio", publishedAt: null },
      reason: row.reason,
      dismissedAt: row.dismissed_at,
      restoreLabel: `lo detectado de ${row.repo_full_name} (${short})`,
      fields: { repo_full_name: row.repo_full_name, document_id: row.document_id ?? "" },
    };
  });
}
