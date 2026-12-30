import { AlertTriangle, ChevronDown, ExternalLink, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TONE_CLASSES } from "@/components/status-badge";
import { formatDate } from "@/lib/format";
import { getDetectedRadar, getUnrangedRadar } from "@/lib/get-radar-detected";
import {
  detectedRangeLabel,
  detectedSourceLabel,
  groupByKind,
  repoUrl,
  type DetectedEntry,
} from "@/lib/radar-detected";
import { cn } from "@/lib/utils";
import { chevronClass, summaryClass } from "./disclosure";
import { LatestRelease } from "./latest-release";
import { nameLinkClass, RadarRow, rowListClass, textLinkClass } from "./radar-row";

function DetectedRow({ entry: e }: { entry: DetectedEntry }) {
  return (
    <RadarRow
      title={
        <a href={repoUrl(e.repo_full_name)} rel="noreferrer" className={cn(nameLinkClass, "underline")}>
          {e.name}
        </a>
      }
      badge={
        <Badge className={TONE_CLASSES.warning}>
          <AlertTriangle aria-hidden />
          Sin verificar
        </Badge>
      }
      firmware={
        <>
          <p className="font-mono text-sm">{detectedRangeLabel(e)}</p>
          <p className="text-xs leading-6 text-muted-foreground">
            Fuente del firmware:{" "}
            <a href={e.source_url} rel="noreferrer" className={textLinkClass}>
              {detectedSourceLabel(e)}
              <span className="sr-only"> de {e.name}</span>
              <ExternalLink aria-hidden className="ml-1 inline size-3" />
            </a>
            {e.published_at && (
              <>
                {" "}
                · <time dateTime={e.published_at}>{formatDate(e.published_at)}</time>
              </>
            )}
            {e.firmware_source === "llm" && " · estimado por IA"}
          </p>
        </>
      }
      release={<LatestRelease repo={e.repo_full_name} name={e.name} tag={e.latest_release_tag} at={e.latest_release_at} />}
    />
  );
}

/**
 * SPEC017 / RF3, D1, D6 — Projects detected from the followed repos' releases (or README), by category,
 * shown after the verified ones and never counted as compatible. Each category is folded in a `<details>`
 * with its count (no JavaScript), so dozens of projects stay scannable. `compact` is the block inside a
 * card. Renders nothing when there are none or the query fails, so the verified radar keeps working.
 */
export async function DetectedBlock({ fw, compact = false }: { fw: string; compact?: boolean }) {
  const data = await getDetectedRadar(fw);
  if (!data.ok || data.entries.length === 0) return null;
  const Heading = compact ? "h3" : "h2";
  return (
    <section
      aria-labelledby="detected"
      className={cn(
        "flex flex-col gap-3 rounded-lg border border-dashed border-warning-foreground",
        compact ? "p-3" : "p-3 sm:p-4",
      )}
    >
      <Heading id="detected" className={compact ? "text-base font-semibold" : "text-lg font-semibold"}>
        Detectado automáticamente, sin verificar
      </Heading>
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
        <span>
          Rango leído de las releases o del README de proyectos que seguimos para {fw}. Ninguna persona lo ha
          comprobado: no cuenta como compatible.
        </span>
      </p>
      <div className="flex flex-col divide-y">
        {groupByKind(data.entries).map((group) => (
          <details key={group.kind} className="group text-sm [&[open]]:pb-3">
            <summary className={cn(summaryClass, "flex min-h-11 items-center justify-between gap-3 rounded-sm font-medium")}>
              {compact ? (
                `${group.label} (${group.items.length})`
              ) : (
                <h3 className="min-w-0 text-base">
                  {group.label} ({group.items.length})
                </h3>
              )}
              <ChevronDown aria-hidden className={chevronClass} />
            </summary>
            <ul className={rowListClass}>
              {group.items.map((e) => (
                <DetectedRow key={e.repo_full_name} entry={e} />
              ))}
            </ul>
          </details>
        ))}
      </div>
    </section>
  );
}

/**
 * SPEC017 / D7 — Warning (neutral card, colour only in the icon and the count) about the followed projects with no known firmware range, at the end
 * of `/firmware` and `/firmware/[version]`. The essential warning is always visible; the full explanation
 * and the list (a dozen or more) are folded in a `<details>`, without JavaScript (SPEC028 / D9). Renders nothing when there are none or on failure.
 */
export async function UnrangedWarning() {
  const data = await getUnrangedRadar();
  if (!data.ok || data.entries.length === 0) return null;
  const count = data.entries.length;
  return (
    <section
      aria-labelledby="unranged"
      className="flex flex-col gap-2 rounded-2xl border bg-card px-4 py-3 text-card-foreground sm:px-5 sm:py-4"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="unranged" className="flex items-start gap-2 text-xl font-semibold">
          <TriangleAlert aria-hidden className="mt-1 size-5 shrink-0 text-warning-foreground" />
          Firmware sin confirmar
        </h2>
        <Badge className={TONE_CLASSES.warning}>{count === 1 ? "1 proyecto" : `${count} proyectos`}</Badge>
      </div>
      <p className="text-sm text-muted-foreground">
        <strong className="font-medium text-foreground">No sabemos en qué versiones funciona{count === 1 ? "" : "n"}.</strong>{" "}
        No {count === 1 ? "lo des por compatible" : "los des por compatibles"} con ninguna.
      </p>
      <details className="group text-sm">
        <summary className={cn(summaryClass, "flex min-h-11 items-center justify-between gap-3 rounded-sm font-medium wrap-anywhere")}>
          {count === 1 ? "Ver el proyecto sin confirmar" : `Ver los ${count} proyectos sin confirmar`}
          <ChevronDown aria-hidden className={chevronClass} />
        </summary>
        <div className="mt-2 flex flex-col gap-4 border-t pt-4">
          <p className="text-muted-foreground">
            No hemos encontrado un rango de firmware claro en las releases estables ni en el README de{" "}
            {count === 1 ? "este proyecto" : "estos proyectos"}, y nadie lo ha verificado.
          </p>
          {groupByKind(data.entries).map((group) => (
            <div key={group.kind} className="flex flex-col gap-1">
              <h3 className="text-muted-foreground">{group.label}</h3>
              <ul className="grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                {group.items.map((e) => (
                  <li key={e.repo_full_name} className="min-w-0">
                    <a
                      href={repoUrl(e.repo_full_name)}
                      rel="noreferrer"
                      className="inline-block min-h-6 rounded-sm py-0.5 font-medium underline underline-offset-4 outline-none wrap-anywhere focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {e.repo_full_name}
                      <ExternalLink aria-hidden className="ml-1 inline size-3" />
                    </a>
                    <LatestRelease
                      repo={e.repo_full_name}
                      name={e.name}
                      tag={e.latest_release_tag}
                      at={e.latest_release_at}
                      className="text-xs text-muted-foreground"
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>
    </section>
  );
}
