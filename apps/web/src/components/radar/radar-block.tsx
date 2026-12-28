import Link from "next/link";
import { Suspense } from "react";
import { DetectedBlock } from "@/components/radar/detected-block";
import { StatusBadge } from "@/components/status-badge";
import { getRadarData } from "@/lib/get-radar";
import { MATRIX_STATUS } from "@/lib/status";
import { buildRadar, firmwarePath, normalizeVersion, quickVersions, statusMessage } from "@/lib/radar";
import { countByState } from "@/lib/radar-matrix";
import { FirmwareForm } from "./firmware-form";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  /** Page that holds the block: where the form submits (`?fw=`). */
  action?: string;
  /** Link of the quick chips (see `FirmwareForm`). */
  chipHref?: (version: string) => string;
  /** The page shows the latest firmware by itself (`/firmware`). */
  hideLatest?: boolean;
};

/** SPEC004 / RF6 — Compact "Radar de firmware" block (`?fw=`): the home page and `/firmware`. */
export async function RadarBlock({ searchParams, action, chipHref, hideLatest = false }: Props) {
  const raw = (await searchParams).fw;
  const input = Array.isArray(raw) ? raw[0] : raw;
  const fw = normalizeVersion(input);
  const error = input && fw === null ? "Versión no válida. Usa el formato 13.60." : null;

  const data = await getRadarData(fw);
  if (!data.ok || data.info === null) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        El radar de firmware no está disponible ahora mismo.
      </p>
    );
  }

  const radar = fw ? buildRadar(fw, data.info, data.entries, data.signals) : null;
  const message = radar && statusMessage(radar);
  const counts = radar ? countByState(radar) : null;
  const total = counts ? counts.works + counts.partial + counts.patched : 0;

  return (
    <div className="flex flex-col gap-4">
      <FirmwareForm
        value={fw ?? input}
        versions={quickVersions(data.ranges)}
        error={error}
        action={action}
        chipHref={chipHref}
      />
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
            <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
              {radar.groups.map((g) => (
                <div key={g.kind} className="contents">
                  <dt className="font-medium">{g.label}</dt>
                  <dd className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {g.items.map((i) => (
                      <span key={i.id} className="inline-flex items-center gap-1">
                        {i.name}
                        {i.state === "partial" && <StatusBadge kind="matrix" status="partial" />}
                      </span>
                    ))}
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
          {radar.status !== "beyond_latest" && (
            <Suspense fallback={null}>
              <DetectedBlock fw={radar.fw} headingLevel={3} />
            </Suspense>
          )}
          {radar.status !== "beyond_latest" && (
            <Link href={firmwarePath(radar.fw)} className="text-sm underline underline-offset-4">
              Ver detalle y matriz visual de {radar.fw}
              {radar.signals.length > 0 && ` (${radar.signals.length} pendiente(s) de revisar)`} →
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
