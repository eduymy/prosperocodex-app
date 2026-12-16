import { formatRelative } from "@/lib/ranking";
import { formatRange, STATE_LABELS, staleWarning, type RadarEntry } from "@/lib/radar";

const STATE_STYLES: Record<RadarEntry["state"], string> = {
  works: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200",
  partial: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200",
  patched: "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200",
};

type Props = { entry: RadarEntry; staleAfterDays: number; now: Date };

/** One verified tool: state (text, never only colour), range, notes, source and freshness. */
export function RadarCard({ entry, staleAfterDays, now }: Props) {
  const href = entry.repo_full_name ? `https://github.com/${entry.repo_full_name}` : entry.source_url;
  return (
    <li className="flex flex-col gap-2 rounded border border-neutral-200 p-4 dark:border-neutral-800">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <a href={href} className="font-medium underline-offset-4 hover:underline">
          {entry.name}
        </a>
        <span className={`rounded px-1.5 py-0.5 text-xs ${STATE_STYLES[entry.state]}`}>
          {STATE_LABELS[entry.state]}
        </span>
      </div>
      <p className="font-mono text-sm">Firmware {formatRange(entry.firmware_min, entry.firmware_max)}</p>
      {entry.notes && <p className="text-sm text-neutral-700 dark:text-neutral-300">{entry.notes}</p>}
      <p className="text-xs text-neutral-500 dark:text-neutral-400">
        Verificado <time dateTime={entry.verified_at}>{formatRelative(entry.verified_at, now)}</time> ·{" "}
        <a href={entry.source_url} className="underline underline-offset-2">
          fuente
        </a>
      </p>
      {entry.stale && (
        <p className="text-xs font-medium text-amber-800 dark:text-amber-300">⚠ {staleWarning(staleAfterDays)}</p>
      )}
    </li>
  );
}
