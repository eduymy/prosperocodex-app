import { getRadarData } from "@/lib/get-radar";
import { normalizeVersion, quickVersions } from "@/lib/radar";
import { FirmwareForm } from "./firmware-form";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  /** Page the form submits to (`?fw=`). */
  action?: string;
  /** Link of the quick chips (see `FirmwareForm`). */
  chipHref?: (version: string) => string;
  /** Full-width card: the latest firmware sits beside the form instead of under it. */
  wide?: boolean;
};

/**
 * SPEC004 / RF6 — Compact "Radar de firmware" card of the home page: the form and the latest firmware.
 * The result of a query lives in `/firmware` (SPEC028).
 */
export async function RadarBlock({ searchParams, action, chipHref, wide = false }: Props) {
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

  const form = (
    <FirmwareForm
      value={fw ?? input}
      versions={quickVersions(data.matrix)}
      error={error}
      action={action}
      chipHref={chipHref}
    />
  );
  const latest = data.info.latest_firmware.toFixed(2);
  if (!wide) {
    return (
      <div className="flex flex-col gap-4">
        {form}
        <p className="text-xs text-muted-foreground">Último firmware publicado por Sony: {latest}.</p>
      </div>
    );
  }
  return (
    <div className="@container">
      <div className="grid gap-4 @2xl:grid-cols-2 @2xl:gap-8">
        <div className="flex flex-col gap-3">{form}</div>
        <div className="flex flex-col justify-center gap-1 @2xl:border-l @2xl:pl-8">
          <p className="text-sm text-muted-foreground">Último firmware publicado por Sony</p>
          <p className="font-mono text-3xl font-bold">{latest}</p>
          <p className="text-sm text-muted-foreground">
            Elige el de tu consola y mira qué funciona, con la fuente y la fecha de cada dato.
          </p>
        </div>
      </div>
    </div>
  );
}
