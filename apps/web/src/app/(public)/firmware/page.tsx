import { ChevronDown, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { UnrangedWarning } from "@/components/radar/detected-block";
import { chevronClass, summaryClass } from "@/components/radar/disclosure";
import { FirmwareForm, FirmwarePanel } from "@/components/radar/firmware-form";
import { FirmwareSummary } from "@/components/radar/firmware-summary";
import { overviewNote, RadarOverview } from "@/components/radar/radar-overview";
import { textLinkClass } from "@/components/radar/radar-row";
import { SiteHeader } from "@/components/site-header";
import { formatDate } from "@/lib/format";
import { getRadarData, getRadarOverview } from "@/lib/get-radar";
import { buildRadar, buildUnsupported, normalizeVersion } from "@/lib/radar";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Radar de firmware · Prospero Codex",
  description: "Qué proyectos de la scene de PS5 funcionan en cada firmware, con su última versión y la fuente de cada dato.",
};

const unavailable = (
  <p role="status" className="text-sm text-muted-foreground">
    El radar de firmware no está disponible ahora mismo.
  </p>
);

const loading = (text: string, minHeight: string) => <p className={`${minHeight} text-sm text-muted-foreground`}>{text}</p>;

/** Latest firmware of Sony with its date and source, inside the panel (SPEC028 / D1). */
async function LatestFirmware() {
  const data = await getRadarOverview();
  if (!data.ok) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        El último firmware de Sony no está disponible ahora mismo.
      </p>
    );
  }
  const { info } = data;
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 @2xl:flex-col @2xl:items-start">
      <p className="text-sm font-medium">Último firmware de Sony</p>
      <p className="font-mono text-3xl font-semibold tabular-nums">{info.latest_firmware.toFixed(2)}</p>
      <p className="basis-full text-sm leading-6 text-muted-foreground @2xl:basis-auto">
        Comprobado el <time dateTime={info.latest_verified_at}>{formatDate(info.latest_verified_at)}</time> ·{" "}
        <a href={info.latest_source_url} rel="noreferrer" className={textLinkClass}>
          Fuente<span className="sr-only"> del último firmware</span>
          <ExternalLink aria-hidden className="ml-1 inline size-3" />
        </a>
      </p>
    </div>
  );
}

/** The field and, inside, the latest firmware. */
function QueryCard({ children }: { children: ReactNode }) {
  return (
    <section aria-labelledby="consola">
      {/* No <Suspense>: cached data, and inside the fallback of the page a nested one is only placed by JS. */}
      <FirmwarePanel latest={<LatestFirmware />}>{children}</FirmwarePanel>
    </section>
  );
}

async function MatrixSummary({ fw }: { fw: string | null }) {
  const data = await getRadarOverview();
  if (!data.ok) return unavailable;
  return (
    <>
      <p className="text-sm text-muted-foreground">
        Cuántas de las {data.overview.total} herramientas de la matriz cubre cada tramo. Abre un tramo para ver cada
        versión y su detalle.
      </p>
      <RadarOverview overview={data.overview} fw={fw} />
      <p className="text-xs text-muted-foreground">{overviewNote(data.overview)}</p>
    </>
  );
}

/** Everything under the query and its result. Cached data; `fw` only says which tier is open. */
function BelowQuery({ fw }: { fw: string | null }) {
  return (
    <>
      <section aria-labelledby="matriz" className="flex flex-col gap-3">
        <h2 id="matriz" className="text-xl font-semibold">
          Herramientas verificadas por versión
        </h2>
        <MatrixSummary fw={fw} />
      </section>

      <UnrangedWarning />

      <section aria-labelledby="como" className="rounded-2xl border">
        <details className="group rounded-[inherit]">
          <summary className={cn(summaryClass, "flex min-h-12 items-center justify-between gap-3 px-4 py-3 sm:px-5")}>
            <h2 id="como" className="text-xl font-semibold">
              Cómo funciona el radar
            </h2>
            <ChevronDown aria-hidden className={chevronClass} />
          </summary>
          <ul className="flex list-disc flex-col gap-1.5 pr-4 pb-4 pl-9 text-sm text-muted-foreground">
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
        </details>
      </section>
    </>
  );
}

/** The part of the page that depends on `?fw=`. */
async function Radar({ searchParams }: Pick<PageProps<"/firmware">, "searchParams">) {
  const raw = (await searchParams).fw;
  const input = Array.isArray(raw) ? raw[0] : raw;
  const fw = normalizeVersion(input);
  const error = input && fw === null ? "Versión no válida. Usa el formato 13.60." : null;
  const data = await getRadarData(fw);
  const info = data.ok ? data.info : null;
  return (
    <>
      <QueryCard>
        {info ? <FirmwareForm value={fw ?? input} error={error} action="/firmware" hero /> : unavailable}
      </QueryCard>
      {data.ok && info && fw && (
        <FirmwareSummary
          radar={buildRadar(fw, info, data.entries, data.signals)}
          unsupported={buildUnsupported(fw, Number(info.latest_firmware), data.matrix)}
        />
      )}
      <BelowQuery fw={fw} />
    </>
  );
}

/** SPEC013 / RF3 — "Radar": index of the firmware section. The per-version detail is `/firmware/[version]`. */
export default function FirmwareIndexPage({ searchParams }: PageProps<"/firmware">) {
  return (
    <>
      <SiteHeader current="/firmware" />
      <main id="contenido" tabIndex={-1} className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 focus:outline-none sm:px-8 wrap-break-word hyphens-auto">
        <header>
          <h1 className="font-display text-3xl font-bold">Radar de firmware</h1>
          <p className="text-muted-foreground">
            Qué funciona en cada versión del firmware de PS5. Cada dato enlaza a su fuente y lleva fecha.
          </p>
        </header>

        {/*
          The result of `?fw=` has no predictable height. The fallback and the content are different DOM
          trees, both with the sections below: on swap they are inserted, not moved, so there is no layout
          shift. The fallback (with those sections) is what the prerendered shell shows.
        */}
        <Suspense
          fallback={
            <>
              <QueryCard>{loading("Cargando radar…", "min-h-20")}</QueryCard>
              <BelowQuery fw={null} />
            </>
          }
        >
          <Radar searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
