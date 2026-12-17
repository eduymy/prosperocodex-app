import { formatRelative } from "@/lib/ranking";
import { StatusBadge } from "@/components/status-badge";
import { formatRange, staleWarning, type RadarEntry } from "@/lib/radar";

type Props = { entry: RadarEntry; staleAfterDays: number; now: Date };

/** One verified tool: state (text, never only colour), range, notes, source and freshness. */
export function RadarCard({ entry, staleAfterDays, now }: Props) {
  const href = entry.repo_full_name ? `https://github.com/${entry.repo_full_name}` : entry.source_url;
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <a href={href} className="font-medium underline-offset-4 hover:underline">
          {entry.name}
        </a>
        <StatusBadge kind="matrix" status={entry.state} />
      </div>
      <p className="font-mono text-sm">Firmware {formatRange(entry.firmware_min, entry.firmware_max)}</p>
      {entry.notes && <p className="text-sm text-muted-foreground">{entry.notes}</p>}
      <p className="text-xs text-muted-foreground">
        Verificado <time dateTime={entry.verified_at}>{formatRelative(entry.verified_at, now)}</time> ·{" "}
        <a href={entry.source_url} className="underline underline-offset-2">
          fuente
        </a>
      </p>
      {entry.stale && (
        <p className="flex flex-wrap items-center gap-2 text-xs">
          <StatusBadge kind="validity" status="warning" label="Desfasada" />
          {staleWarning(staleAfterDays)}
        </p>
      )}
    </li>
  );
}
