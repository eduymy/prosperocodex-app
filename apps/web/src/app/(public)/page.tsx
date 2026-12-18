import Link from "next/link";
import { Suspense } from "react";
import { Features } from "@/components/home/features";
import { HeroMotionToggle } from "@/components/home/hero-motion-toggle";
import { HomeCard } from "@/components/home/home-card";
import { AlertsPreview, RankingPreview, SearchExamples } from "@/components/home/home-previews";
import { HoverLift } from "@/components/motion/hover-lift";
import { Stagger, StaggerItem } from "@/components/motion/reveal";
import { RadarBlock } from "@/components/radar/radar-block";
import { SearchForm } from "@/components/search/search-form";
import { SiteHeader } from "@/components/site-header";
import { firmwarePath } from "@/lib/radar";

const fallback = (text: string) => <p className="text-sm text-muted-foreground">{text}</p>;
// The radar card sends the form to `/firmware`, so it never reads this page's query string.
const NO_PARAMS = Promise.resolve({});

/** SPEC013 / D1 — Home: hero with the search box, a preview card per section, and "Qué ofrece". */
export default function Home() {
  return (
    <>
      <SiteHeader current="/" />
      <main id="contenido" tabIndex={-1} className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 py-8 focus:outline-none sm:px-8">
        <section aria-labelledby="titulo" className="hero relative isolate flex flex-col gap-5 overflow-hidden rounded-2xl border p-6 sm:p-10">
          <div aria-hidden className="hero-bg absolute inset-0 -z-10" />
          <div className="flex max-w-2xl flex-col gap-2">
            <h1 id="titulo" className="text-3xl font-semibold sm:text-4xl">
              Prospero Codex
            </h1>
            <p className="text-lg text-muted-foreground">
              La base de conocimiento viva de la scene de PS5: cada dato con su fuente y su fecha, y filtrado por tu firmware.
            </p>
          </div>
          <div className="max-w-3xl rounded-xl border bg-card/90 p-4 text-card-foreground backdrop-blur-sm">
            <SearchForm idPrefix="home" />
          </div>
          <HeroMotionToggle />
        </section>

        <Stagger className="grid gap-4 lg:grid-cols-2">
          <StaggerItem>
            <HoverLift className="h-full rounded-xl">
              <HomeCard id="card-buscar" title="Buscar" href="/buscar" linkLabel="Ir al buscador">
                <p className="text-sm text-muted-foreground">
                  Resultados con fuente, fecha y rango de firmware. Prueba con:
                </p>
                <SearchExamples />
              </HomeCard>
            </HoverLift>
          </StaggerItem>
          <StaggerItem>
            <HoverLift className="h-full rounded-xl">
              <HomeCard id="card-radar" title="Radar de firmware" href="/firmware" linkLabel="Ver el radar">
                <Suspense fallback={fallback("Cargando radar…")}>
                  <RadarBlock searchParams={NO_PARAMS} action="/firmware" chipHref={firmwarePath} />
                </Suspense>
              </HomeCard>
            </HoverLift>
          </StaggerItem>
          <StaggerItem className="lg:col-span-2">
            <HomeCard id="card-alertas" title="Alertas recientes" href="/alertas" linkLabel="Ver todas">
              <Suspense fallback={fallback("Cargando alertas…")}>
                <AlertsPreview />
              </Suspense>
            </HomeCard>
          </StaggerItem>
          <StaggerItem className="lg:col-span-2">
            <HomeCard id="card-ranking" title="Top 3 apps activas" href="/ranking" linkLabel="Ver el ranking completo">
              <Suspense fallback={fallback("Cargando ranking…")}>
                <RankingPreview />
              </Suspense>
            </HomeCard>
          </StaggerItem>
        </Stagger>

        <Features />

        <footer className="border-t pt-4 text-sm text-muted-foreground">
          Solo homebrew y proyectos públicos ·{" "}
          <Link href="/estado" className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Estado del sistema
          </Link>
        </footer>
      </main>
    </>
  );
}
