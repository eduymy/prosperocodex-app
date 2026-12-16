import Link from "next/link";
import { getRadarData } from "@/lib/get-radar";
import { buildRadar, firmwarePath, normalizeVersion, quickVersions, statusMessage } from "@/lib/radar";
import { FirmwareForm } from "./firmware-form";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** SPEC004 / RF6 — Compact "Radar de firmware" block for the dashboard (`?fw=`). */
export async function RadarBlock({ searchParams }: Props) {
  const raw = (await searchParams).fw;
  const input = Array.isArray(raw) ? raw[0] : raw;
  const fw = normalizeVersion(input);
  const error = input && fw === null ? "Versión no válida. Usa el formato 13.60." : null;

  const data = await getRadarData(fw);
  if (!data.ok || data.info === null) {
    return (
      <p role="status" className="text-sm text-neutral-600 dark:text-neutral-300">
        El radar de firmware no está disponible ahora mismo.
      </p>
    );
  }

  const radar = fw ? buildRadar(fw, data.info, data.entries, data.signals) : null;
  const message = radar && statusMessage(radar);

  return (
    <div className="flex flex-col gap-4">
      <FirmwareForm value={fw ?? input} versions={quickVersions(data.ranges)} error={error} />
      {radar && (
        <div className="flex flex-col gap-3" aria-live="polite">
          {message && <p className="text-sm">{message}</p>}
          {radar.groups.length > 0 && (
            <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
              {radar.groups.map((g) => (
                <div key={g.kind} className="contents">
                  <dt className="font-medium">{g.label}</dt>
                  <dd>{g.items.map((i) => i.name + (i.state === "partial" ? " (parcial)" : "")).join(", ")}</dd>
                </div>
              ))}
            </dl>
          )}
          {radar.groups.some((g) => g.items.some((i) => i.stale)) && (
            <p className="text-xs text-amber-800 dark:text-amber-300">
              ⚠ Algún dato tiene más de {radar.staleAfterDays} días: revisa el detalle.
            </p>
          )}
          {radar.status !== "beyond_latest" && (
            <Link href={firmwarePath(radar.fw)} className="text-sm underline underline-offset-4">
              Ver detalle de {radar.fw}
              {radar.signals.length > 0 && ` (${radar.signals.length} pendiente(s) de revisar)`} →
            </Link>
          )}
        </div>
      )}
      <p className="text-xs text-neutral-500 dark:text-neutral-400">
        Último firmware publicado por Sony: {radar?.latestFirmware ?? data.info.latest_firmware.toFixed(2)}.
      </p>
    </div>
  );
}
