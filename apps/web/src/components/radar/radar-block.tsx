import Link from "next/link";
import { DetectedBlock } from "@/components/radar/detected-block";
import { StatusBadge } from "@/components/status-badge";
import { formatDate } from "@/lib/format";
import { getRadarData } from "@/lib/get-radar";
import { MATRIX_STATUS } from "@/lib/status";
import {
  buildRadar,
  firmwarePath,
  formatRange,
  normalizeVersion,
  quickVersions,
  statusMessage,
} from "@/lib/radar";
import { countByState } from "@/lib/radar-matrix";
import { FirmwareForm, FirmwarePanel } from "./firmware-form";
import { LatestRelease } from "./latest-release";
import { textLinkClass } from "./radar-row";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  /** Page that holds the block: where the form submits (`?fw=`). */
  action?: string;
  /** Link of the quick chips (see `FirmwareForm`). */
  chipHref?: (version: string) => string;
  /** The page shows the latest firmware by itself (`/firmware`). */
  hideLatest?: boolean;
  /** `/firmware`: the version in large, centred over the mark (SPEC025 / D6). */
  hero?: boolean;
  /** Full-width card of the home page: the latest firmware sits beside the form instead of under it. */
  wide?: boolean;
};

/** SPEC004 / RF6 — Compact "Radar de firmware" block (`?fw=`): the home page and `/firmware`. */
export async function RadarBlock({ searchParams, action, chipHref, hideLatest = false, hero = false, wide = false }: Props) {
  const raw = (await searchParams).fw;
  const input = Array.isArray(raw) ? raw[0] : raw;
  const fw = normalizeVersion(input);
  const error = input && fw === null ? "Versión no válida. Usa el formato 13.60." : null;

  const data = await getRadarData(fw);
  if (!data.ok || data.info === null) {
    const unavailable = (
      <p role="status" className="text-sm text-muted-foreground">
        El radar de firmware no está disponible ahora mismo.
      </p>
    );
    return hero ? <FirmwarePanel>{unavailable}</FirmwarePanel> : unavailable;
  }

  const radar = fw ? buildRadar(fw, data.info, data.entries, data.signals) : null;
  const message = radar && statusMessage(radar);
  const counts = radar ? countByState(radar) : null;
  const total = counts ? counts.works + counts.partial + counts.patched : 0;

  const form = (
    <FirmwareForm
      value={fw ?? input}
      versions={quickVersions(data.ranges)}
      error={error}
      action={action}
      chipHref={chipHref}
      hero={hero}
      latest={data.info.latest_firmware.toFixed(2)}
    />
  );
  if (wide && !radar) {
    return (
      <div className="@container">
        <div className="grid gap-4 @2xl:grid-cols-2 @2xl:gap-8">
          <div className="flex flex-col gap-3">{form}</div>
          <div className="flex flex-col justify-center gap-1 @2xl:border-l @2xl:pl-8">
            <p className="text-sm text-muted-foreground">Último firmware publicado por Sony</p>
            <p className="font-mono text-3xl font-bold">{data.info.latest_firmware.toFixed(2)}</p>
            <p className="text-sm text-muted-foreground">
              Elige el de tu consola y mira qué funciona, con la fuente y la fecha de cada dato.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="@container flex flex-col gap-4">
      {form}
      {radar && (
        <div className="flex flex-col gap-3" aria-live="polite">
          {message && <p className="text-sm">{message}</p>}
          {counts && total > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-medium">Resumen de la matriz para {radar.fw}</p>
              <ul aria-label={`Herramientas por estado en ${radar.fw}`} className="flex flex-wrap gap-2">
                {(Object.keys(MATRIX_STATUS) as (keyof typeof MATRIX_STATUS)[]).map((state) => (
                  <li key={state}>
                    <StatusBadge
                      kind="matrix"
                      status={state}
                      label={`${MATRIX_STATUS[state].label}: ${counts[state]}`}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {radar.groups.length > 0 && (
            <dl className="grid gap-3 text-sm @2xl:grid-cols-2">
              {radar.groups.map((g) => (
                <div key={g.kind} className="flex min-w-0 flex-col content-start gap-1">
                  <dt className="font-medium">{g.label}</dt>
                  <dd>
                    <ul className="flex flex-col gap-2 border-l pl-3">
                      {g.items.map((i) => (
                        <li key={i.id} className="flex flex-col gap-0.5">
                          <span className="flex flex-wrap items-center gap-2 wrap-anywhere">
                            {i.name}
                            {i.state === "partial" && <StatusBadge kind="matrix" status="partial" />}
                          </span>
                          <LatestRelease
                            repo={i.repo_full_name}
                            name={i.name}
                            tag={i.latest_release_tag}
                            at={i.latest_release_at}
                            className="text-xs"
                          />
                          <span className="text-xs leading-6 text-muted-foreground">
                            Firmware {formatRange(i.firmware_min, i.firmware_max)} · verificado el{" "}
                            <time dateTime={i.verified_at}>{formatDate(i.verified_at)}</time> ·{" "}
                            <a
                              href={i.source_url}
                              className={textLinkClass}
                            >
                              fuente<span className="sr-only"> del firmware de {i.name}</span>
                            </a>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {radar.groups.some((g) => g.items.some((i) => i.stale)) && (
            <p className="text-xs font-medium text-warning-foreground">
              ⚠ Algún dato tiene más de {radar.staleAfterDays} días: revisa el detalle.
            </p>
          )}
          {/* No inner <Suspense>: the whole block streams at once, so nothing below it moves later (CLS). */}
          {radar.status !== "beyond_latest" && <DetectedBlock fw={radar.fw} compact />}
          {radar.status !== "beyond_latest" && (
            <Link
              href={firmwarePath(radar.fw)}
              className="inline-flex min-h-10 items-center self-start rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Ver detalle y matriz visual de {radar.fw}
              {radar.signals.length > 0 &&
                ` (${radar.signals.length} ${radar.signals.length === 1 ? "pendiente" : "pendientes"} de revisar)`}{" "}
              →
            </Link>
          )}
        </div>
      )}
      {!hideLatest && (
        <p className="text-xs text-muted-foreground">
          Último firmware publicado por Sony: {radar?.latestFirmware ?? data.info.latest_firmware.toFixed(2)}.
        </p>
      )}
    </div>
  );
}
