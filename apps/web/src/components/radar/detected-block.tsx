import { AlertTriangle, ExternalLink, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TONE_CLASSES } from "@/components/status-badge";
import { formatDate } from "@/lib/format";
import { getDetectedRadar, getUnrangedRadar } from "@/lib/get-radar-detected";
import { detectedRangeLabel, detectedSourceLabel, groupByKind, repoUrl } from "@/lib/radar-detected";

const linkClass =
  "inline-flex items-center gap-1 rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * SPEC017 / RF3, D1, D6 — Tools detected from the followed repos' releases (or README), shown after
 * the verified ones and never counted as compatible. Renders nothing when there are none or the
 * query fails, so the verified radar keeps working.
 */
export async function DetectedBlock({ fw, headingLevel = 2 }: { fw: string; headingLevel?: 2 | 3 }) {
  const data = await getDetectedRadar(fw);
  if (!data.ok || data.entries.length === 0) return null;
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const KindHeading = headingLevel === 2 ? "h3" : "h4";
  return (
    <section
      aria-labelledby="detected"
      className="flex flex-col gap-3 rounded-lg border border-dashed border-warning-foreground p-4"
    >
      <Heading id="detected" className={headingLevel === 2 ? "text-lg font-semibold" : "text-base font-semibold"}>
        Detectado automáticamente, sin verificar
      </Heading>
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
        <span>
          Rango leído de la release (o del README) de repos que seguimos para {fw}. Ninguna persona lo ha comprobado:
          no cuenta como compatible.
        </span>
      </p>
      {groupByKind(data.entries).map((group) => (
        <div key={group.kind} className="flex flex-col gap-2">
          <KindHeading className="text-sm font-medium">{group.label}</KindHeading>
          <ul className={headingLevel === 2 ? "grid gap-3 sm:grid-cols-2" : "flex flex-col gap-3"}>
            {group.items.map((e) => (
              <li key={e.repo_full_name} className="flex flex-col gap-2 rounded-lg border p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <a href={repoUrl(e.repo_full_name)} rel="noreferrer" className={`${linkClass} min-w-0 font-medium wrap-anywhere`}>
                    {e.name}
                  </a>
                  <Badge className={TONE_CLASSES.warning}>
                    <AlertTriangle aria-hidden />
                    Sin verificar
                  </Badge>
                </div>
                <p className="font-mono text-sm">{detectedRangeLabel(e)}</p>
                <p className="text-xs text-muted-foreground">
                  Fuente:{" "}
                  <a href={e.source_url} rel="noreferrer" className={linkClass}>
                    {detectedSourceLabel(e.origin)}
                    <span className="sr-only"> de {e.name}</span>
                    <ExternalLink aria-hidden className="size-3" />
                  </a>
                  {e.published_at && (
                    <>
                      {" "}
                      · <time dateTime={e.published_at}>{formatDate(e.published_at)}</time>
                    </>
                  )}
                  {e.firmware_source === "llm" && " · estimado por IA"}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/**
 * SPEC017 / D7 — Prominent warning with the followed radar repos for which no firmware range is known,
 * at the end of `/firmware` and `/firmware/[version]`. Renders nothing when there are none or on failure.
 */
export async function UnrangedWarning() {
  const data = await getUnrangedRadar();
  if (!data.ok || data.entries.length === 0) return null;
  return (
    <section
      aria-labelledby="unranged"
      className="flex flex-col gap-3 rounded-xl border-2 border-warning-foreground bg-warning p-5 text-warning-foreground"
    >
      <h2 id="unranged" className="flex items-start gap-2 text-lg font-semibold">
        <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
        Firmware sin confirmar: no sabemos en qué versiones funciona
      </h2>
      <p className="text-sm">
        Seguimos estos repos, pero no hemos encontrado un rango de firmware claro en sus releases estables ni en su
        README, y nadie lo ha verificado. No los des por compatibles con ninguna versión.
      </p>
      {groupByKind(data.entries).map((group) => (
        <div key={group.kind} className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{group.label}</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {group.items.map((e) => (
              <li key={e.repo_full_name}>
                <a
                  href={repoUrl(e.repo_full_name)}
                  rel="noreferrer"
                  className="rounded-sm font-medium underline underline-offset-4 outline-none wrap-anywhere focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {e.repo_full_name}
                  <ExternalLink aria-hidden className="ml-1 inline size-3" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
