import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Reveal } from "@/components/motion/reveal";
import { UnrangedWarning } from "@/components/radar/detected-block";
import { RadarBlock } from "@/components/radar/radar-block";
import { overviewNote, RadarOverview } from "@/components/radar/radar-overview";
import { SiteHeader } from "@/components/site-header";
import { formatDate } from "@/lib/format";
import { getRadarOverview } from "@/lib/get-radar";
import { firmwarePath } from "@/lib/radar";

export const metadata: Metadata = {
  title: "Radar de firmware · Prospero Codex",
  description: "Qué herramientas de la scene de PS5 funcionan en cada firmware, según una matriz verificada a mano.",
};

const unavailable = (
  <p role="status" className="text-sm text-muted-foreground">
    El radar de firmware no está disponible ahora mismo.
  </p>
);

async function LatestFirmware() {
  const data = await getRadarOverview();
  if (!data.ok) return unavailable;
  const { info } = data;
  return (
    <div className="flex flex-col gap-1">
      <p className="font-mono text-4xl font-semibold tabular-nums">{info.latest_firmware.toFixed(2)}</p>
      <p className="text-sm text-muted-foreground">
        Último firmware publicado por Sony, comprobado el{" "}
        <time dateTime={info.latest_verified_at}>{formatDate(info.latest_verified_at)}</time>.{" "}
        <a
          href={info.latest_source_url}
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Fuente
          <ExternalLink aria-hidden className="size-3" />
        </a>
      </p>
    </div>
  );
}

async function MatrixSummary() {
  const data = await getRadarOverview();
  if (!data.ok) return unavailable;
  return (
    <div className="flex flex-col gap-3">
      <RadarOverview overview={data.overview} />
      <p className="text-xs text-muted-foreground">{overviewNote(data.overview)}</p>
    </div>
  );
}

// The fallback reserves about the height of the content (measured at 375-1366 px, 18-12-2026), so the
// sections below do not jump when the streamed content replaces it (CLS).
const fallback = (text: string, minHeight: string) => <p className={`${minHeight} text-sm text-muted-foreground`}>{text}</p>;

/** SPEC013 / RF3 — "Radar": index of the firmware section. The per-version detail is `/firmware/[version]`. */
export default function FirmwareIndexPage({ searchParams }: PageProps<"/firmware">) {
  return (
    <>
      <SiteHeader current="/firmware" />
      <main id="contenido" tabIndex={-1} className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-8 focus:outline-none sm:px-8">
        <header>
          <h1 className="font-display text-3xl font-bold">Radar de firmware</h1>
          <p className="text-muted-foreground">
            Qué funciona en cada versión del firmware de PS5. Cada dato enlaza a su fuente y lleva fecha.
          </p>
        </header>

        <div className="grid gap-6 md:grid-cols-2">
          <section aria-labelledby="consola" className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground">
            <h2 id="consola" className="text-xl font-semibold">
              Consulta tu versión
            </h2>
            <Suspense fallback={fallback("Cargando radar…", "min-h-22")}>
              <RadarBlock searchParams={searchParams} action="/firmware" chipHref={firmwarePath} hideLatest />
            </Suspense>
          </section>

          <section aria-labelledby="ultimo" className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground">
            <h2 id="ultimo" className="text-xl font-semibold">
              Última versión
            </h2>
            <Suspense fallback={fallback("Cargando…", "min-h-21")}>
              <LatestFirmware />
            </Suspense>
          </section>
        </div>

        <section aria-labelledby="matriz">
          <Reveal className="flex flex-col gap-3">
            <h2 id="matriz" className="text-xl font-semibold">
              Herramientas verificadas por versión
            </h2>
            <p className="text-sm text-muted-foreground">
              Cuántas herramientas de la matriz cubren cada versión. Pulsa una versión para ver su detalle.
            </p>
            <Suspense fallback={fallback("Cargando matriz…", "min-h-48")}>
              <MatrixSummary />
            </Suspense>
          </Reveal>
        </section>

        <Suspense fallback={null}>
          <UnrangedWarning />
        </Suspense>

        <section aria-labelledby="como" className="flex flex-col gap-2 rounded-xl border border-dashed p-4">
          <h2 id="como" className="text-xl font-semibold">
            Cómo funciona el radar
          </h2>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-muted-foreground">
            <li>
              <strong className="font-medium text-foreground">Matriz verificada.</strong> Solo cuenta como compatible lo
              que ha comprobado una persona, con su fuente y su fecha de verificación. Pasado cierto plazo, el dato se
              marca como desfasado.
            </li>
            <li>
              <strong className="font-medium text-foreground">Pendiente de revisar.</strong> Detectado automáticamente,
              sin verificar: releases posteriores a la última verificación que declaran otro rango de firmware. Se
              muestran aparte y nunca suman compatibilidad.
            </li>
            <li>
              <strong className="font-medium text-foreground">Detectado automáticamente.</strong> Herramientas de repos
              que seguimos cuyo rango sale de su release o de su README. Van aparte, marcadas como sin verificar, y
              nunca cuentan como compatibles. Si no hay un rango claro, se avisa de que el firmware está sin
              confirmar.
            </li>
            <li>Solo PS5. Se listan herramientas públicas (homebrew, exploits y documentación), nunca descargas de juegos ni de firmwares.</li>
          </ul>
        </section>
      </main>
    </>
  );
}
