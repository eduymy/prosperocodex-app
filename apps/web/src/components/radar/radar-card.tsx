import { StatusBadge } from "@/components/status-badge";
import { formatDate } from "@/lib/format";
import { formatRange, repoUrl, staleWarning, type RadarEntry } from "@/lib/radar";
import { LatestRelease } from "./latest-release";
import { nameLinkClass, RadarRow, textLinkClass } from "./radar-row";

type Props = {
  entry: RadarEntry;
  staleAfterDays: number;
  /** In a summary that already counts by state: a badge only on what is still to be confirmed. */
  badgeOnlyToConfirm?: boolean;
};

/** One verified tool: state (text, never only colour), range with its source and freshness, latest release. */
export function RadarCard({ entry, staleAfterDays, badgeOnlyToConfirm = false }: Props) {
  const href = entry.repo_full_name ? repoUrl(entry.repo_full_name) : entry.source_url;
  return (
    <RadarRow
      title={
        <a href={href} className={nameLinkClass}>
          {entry.name}
        </a>
      }
      badge={badgeOnlyToConfirm && entry.state === "works" ? null : <StatusBadge kind="matrix" status={entry.state} />}
      firmware={
        <>
          <p className="font-mono text-sm">Firmware {formatRange(entry.firmware_min, entry.firmware_max)}</p>
          <p className="text-xs leading-6 text-muted-foreground">
            Verificado el <time dateTime={entry.verified_at}>{formatDate(entry.verified_at)}</time> ·{" "}
            <a href={entry.source_url} className={textLinkClass}>
              fuente<span className="sr-only"> del firmware de {entry.name}</span>
            </a>
          </p>
        </>
      }
      release={
        <LatestRelease
          repo={entry.repo_full_name}
          name={entry.name}
          tag={entry.latest_release_tag}
          at={entry.latest_release_at}
        />
      }
      extra={
        (entry.notes || entry.stale) && (
          <>
            {entry.notes && <p className="text-sm text-muted-foreground">{entry.notes}</p>}
            {entry.stale && (
              <p className="flex flex-wrap items-center gap-2 text-xs">
                <StatusBadge kind="validity" status="warning" label="Desfasada" />
                {staleWarning(staleAfterDays)}
              </p>
            )}
          </>
        )
      }
    />
  );
}
