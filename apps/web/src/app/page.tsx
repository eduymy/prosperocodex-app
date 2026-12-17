import Link from "next/link";
import { Suspense } from "react";
import { SearchForm } from "@/components/search/search-form";
import { SiteHeader } from "@/components/site-header";
import { AlertsBlock } from "@/components/alerts/alerts-block";
import { RadarBlock } from "@/components/radar/radar-block";
import { TopApps } from "@/components/ranking/top-apps";

/** "Pulso de la Scene" dashboard: alerts (SPEC005), firmware radar (SPEC004) and top apps (SPEC003). */
export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <>
      <SiteHeader current="/" />
      <main id="contenido" tabIndex={-1} className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-8 focus:outline-none sm:px-8">
        <div>
          <h1 className="text-3xl font-semibold">Prospero Codex</h1>
          <p className="text-lg text-muted-foreground">Pulso de la Scene</p>
        </div>

        <section aria-labelledby="buscar" className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground">
          <h2 id="buscar" className="sr-only">
            Buscador
          </h2>
          <SearchForm idPrefix="home" />
          <p className="text-xs text-muted-foreground">Resultados con fuente, fecha y rango de firmware.</p>
        </section>

        <div className="flex flex-1 flex-col gap-10">
          <section aria-labelledby="alertas" className="flex flex-col gap-3">
            <h2 id="alertas" className="text-xl font-semibold">
              Alertas activas
            </h2>
            <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando alertas…</p>}>
              <AlertsBlock />
            </Suspense>
          </section>

          <section aria-labelledby="radar" className="flex flex-col gap-3">
            <h2 id="radar" className="text-xl font-semibold">
              Radar de firmware
            </h2>
            <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando radar…</p>}>
              <RadarBlock searchParams={searchParams} />
            </Suspense>
          </section>

          <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando ranking…</p>}>
            <TopApps searchParams={searchParams} />
          </Suspense>
        </div>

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
