import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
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

/** SPEC013 / D1, SPEC022 / D2 — Home: full-width indigo block with the search box, a preview card per section, and "Qué ofrece". */
export default function Home() {
  return (
    <>
      <SiteHeader current="/" />
      <main id="contenido" tabIndex={-1} className="flex w-full flex-1 flex-col focus:outline-none">
        {/* SPEC022 / D2: one indigo piece with the header. The solid shadow covers the 10px that `page-rise`
            would leave light between both while entering. */}
        <section
          aria-labelledby="titulo"
          className="hero relative bg-brand text-brand-foreground shadow-[0_-10px_0_var(--brand)]"
        >
          {/* Eye of the storm (SPEC022 / D5, D8). Its drawn circle (0.93 of the box) never passes behind the text:
              under `md` it starts below the paragraph; from `md` it stays right of the 30rem text column, hanging
              9rem off the content column (50% - 32rem is the side margin) and, from `2xl`, off the window edge. */}
          {/* The eye is clipped by its own box, not by the section: the suggestions of the search box overflow it. */}
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            <div
              className="hero-eye pointer-events-none absolute -right-24 -bottom-[110px] size-[300px] text-brand-accent opacity-25 md:top-2 md:right-[calc(max(0px,50%-32rem)-9rem)] md:bottom-auto md:size-[360px] md:opacity-[0.32] 2xl:-right-36"
            >
              <Logo className="size-full" />
            </div>
          </div>
          <div className="relative mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 pt-8 pb-24 sm:px-8 md:gap-6 md:pt-12 md:pb-16">
            <div className="relative flex max-w-[30rem] flex-col gap-3">
              <h1
                id="titulo"
                className="font-display text-3xl leading-[1.1] font-bold text-balance md:text-[2.75rem] md:text-wrap"
              >
                La scene de PS5, <span className="md:block">con fuente y fecha</span>
              </h1>
              <p className="text-base md:text-lg">
                Busca por tu firmware y mira qué funciona hoy, qué ha cambiado y quién lo ha publicado.
              </p>
            </div>
            <div className="relative max-w-3xl">
              <SearchForm idPrefix="home" />
            </div>
          </div>
          <HeroMotionToggle />
        </section>

        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 py-8 sm:px-8">
          <Stagger className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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
            Solo homebrew y proyectos públicos
          </footer>
        </div>
      </main>
    </>
  );
}
