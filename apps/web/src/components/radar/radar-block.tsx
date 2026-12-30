import Link from "next/link";
import { getRadarData } from "@/lib/get-radar";
import { FirmwareForm } from "./firmware-form";
import { textLinkClass } from "./radar-row";

/**
 * SPEC004 / RF6 — "Radar de firmware" card of the home page: the form, a link to the tools by version and
 * the latest firmware. The form submits to `/firmware`, where the result lives (SPEC028).
 */
export async function RadarBlock() {
  const data = await getRadarData(null);
  if (!data.ok || data.info === null) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        El radar de firmware no está disponible ahora mismo.
      </p>
    );
  }

  return (
    <div className="@container">
      <div className="grid gap-4 @xl:grid-cols-2 @xl:gap-8">
        <div className="flex flex-col items-start justify-center gap-3">
          <FirmwareForm action="/firmware" />
          <Link href="/firmware#matriz" className={`${textLinkClass} text-sm`}>
            Ver las herramientas por versión
          </Link>
        </div>
        <div className="flex flex-col justify-center gap-1 @xl:border-l @xl:pl-8">
          <p className="text-sm text-muted-foreground">Último firmware publicado por Sony</p>
          <p className="font-mono text-3xl font-bold">{data.info.latest_firmware.toFixed(2)}</p>
          <p className="text-sm text-muted-foreground">
            Escribe el de tu consola y mira qué funciona, con la fuente y la fecha de cada dato.
          </p>
        </div>
      </div>
    </div>
  );
}
