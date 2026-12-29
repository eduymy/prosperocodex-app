import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { UnrangedWarning } from "@/components/radar/detected-block";
import { FirmwarePanel } from "@/components/radar/firmware-form";
import { RadarBlock } from "@/components/radar/radar-block";
import { overviewNote, RadarOverview } from "@/components/radar/radar-overview";
import { textLinkClass } from "@/components/radar/radar-row";
import { SiteHeader } from "@/components/site-header";
import { formatDate } from "@/lib/format";
import { getRadarOverview } from "@/lib/get-radar";
import { firmwarePath } from "@/lib/radar";

export const metadata: Metadata = {
  title: "Radar de firmware · Prospero Codex",
  description: "Qué proyectos de la scene de PS5 funcionan en cada firmware, con su última versión y la fuente de cada dato.",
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
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <p className="font-mono text-4xl font-semibold tabular-nums">{info.latest_firmware.toFixed(2)}</p>
      <p className="min-w-0 flex-1 basis-56 text-sm leading-6 text-muted-foreground">
        Último firmware publicado por Sony, comprobado el{" "}
        <time dateTime={info.latest_verified_at}>{formatDate(info.latest_verified_at)}</time>.{" "}
        <a href={info.latest_source_url} rel="noreferrer" className={textLinkClass}>
          Fuente<span className="sr-only"> del último firmware</span>
          <ExternalLink aria-hidden className="ml-1 inline size-3" />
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

const fallback = (text: string, minHeight: string) => <p className={`${minHeight} text-sm text-muted-foreground`}>{text}</p>;

/** The query and its result; the panel with the field is inside (`FirmwarePanel`, labelled `consola`). */
function QueryCard({ children }: { children: ReactNode }) {
  return (
    <section aria-labelledby="consola" className="flex flex-col gap-4">
      {children}
    </section>
  );
}

/** Everything under the query: cached data that does not depend on `?fw=`. */
function BelowQuery() {
  return (
    <>
      <section aria-labelledby="matriz">
        <div className="flex flex-col gap-3">
          <h2 id="matriz" className="text-xl font-semibold">
            Herramientas verificadas por versión
          </h2>
          <p className="text-sm text-muted-foreground">
            Cuántas herramientas de la matriz cubren cada versión. Pulsa una versión para ver su detalle.
          </p>
          <Suspense fallback={fallback("Cargando matriz…", "min-h-48")}>
            <MatrixSummary />
          </Suspense>
        </div>
      </section>

      {/* No <Suspense>: inside the fallback of the page, a nested one is only placed by JS (qa, SPEC023 / T8). */}
      <UnrangedWarning />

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
            <strong className="font-medium text-foreground">Detectado automáticamente.</strong> Proyectos de todas las
            categorías que seguimos, con un rango leído de sus releases o de su README. Van aparte, marcados como sin
            verificar, y nunca cuentan como compatibles. Si no encontramos un rango, se avisa de que el firmware está
            sin confirmar.
          </li>
          <li>
            <strong className="font-medium text-foreground">Última release.</strong> Siempre se muestra la más
            reciente, con su fecha. Si el firmware sale de una anterior o del README, se indica junto a su fuente.
          </li>
          <li>Solo PS5. Se listan proyectos públicos (homebrew, exploits y documentación), nunca descargas de juegos ni de firmwares.</li>
        </ul>
      </section>
    </>
  );
}

/** SPEC013 / RF3 — "Radar": index of the firmware section. The per-version detail is `/firmware/[version]`. */
export default function FirmwareIndexPage({ searchParams }: PageProps<"/firmware">) {
  return (
    <>
      <SiteHeader current="/firmware" />
      <main id="contenido" tabIndex={-1} className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-8 focus:outline-none sm:px-8 wrap-break-word hyphens-auto">
        <header>
          <h1 className="font-display text-3xl font-bold">Radar de firmware</h1>
          <p className="text-muted-foreground">
            Qué funciona en cada versión del firmware de PS5. Cada dato enlaza a su fuente y lleva fecha.
          </p>
        </header>

        <section aria-labelledby="ultimo" className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-card-foreground">
          <h2 id="ultimo" className="text-xl font-semibold">
            Última versión
          </h2>
          <Suspense fallback={fallback("Cargando…", "min-h-12")}>
            <LatestFirmware />
          </Suspense>
        </section>

        {/*
          The result of `?fw=` has no predictable height. The fallback and the content are different DOM
          trees, both with the sections below: on swap they are inserted, not moved, so there is no layout
          shift. The fallback (with those sections) is what the prerendered shell shows.
        */}
        <Suspense
          fallback={
            <>
              <QueryCard>
                <FirmwarePanel>{fallback("Cargando radar…", "min-h-40")}</FirmwarePanel>
              </QueryCard>
              <BelowQuery />
            </>
          }
        >
          <QueryCard>
            <RadarBlock searchParams={searchParams} action="/firmware" chipHref={firmwarePath} hideLatest hero />
          </QueryCard>
          <BelowQuery />
        </Suspense>
      </main>
    </>
  );
}
