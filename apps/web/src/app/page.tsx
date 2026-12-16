import Link from "next/link";
import { Suspense } from "react";
import { AlertsBlock } from "@/components/alerts/alerts-block";
import { RadarBlock } from "@/components/radar/radar-block";
import { TopApps } from "@/components/ranking/top-apps";

/** "Pulso de la Scene" dashboard: alerts (SPEC005), firmware radar (SPEC004) and top apps (SPEC003). */
export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-8 sm:px-8">
      <header>
        <h1 className="text-3xl font-semibold">Prospero Codex</h1>
        <p className="text-lg text-neutral-600 dark:text-neutral-300">Pulso de la Scene</p>
      </header>

      <main className="flex flex-1 flex-col gap-10">
        <section aria-labelledby="alertas" className="flex flex-col gap-3">
          <h2 id="alertas" className="text-xl font-semibold">
            Alertas activas
          </h2>
          <Suspense fallback={<p className="text-sm text-neutral-500">Cargando alertas…</p>}>
            <AlertsBlock />
          </Suspense>
        </section>

        <section aria-labelledby="radar" className="flex flex-col gap-3">
          <h2 id="radar" className="text-xl font-semibold">
            Radar de firmware
          </h2>
          <Suspense fallback={<p className="text-sm text-neutral-500">Cargando radar…</p>}>
            <RadarBlock searchParams={searchParams} />
          </Suspense>
        </section>

        <Suspense fallback={<p className="text-sm text-neutral-500">Cargando ranking…</p>}>
          <TopApps searchParams={searchParams} />
        </Suspense>
      </main>

      <footer className="border-t border-neutral-200 pt-4 text-sm text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
        Solo homebrew y proyectos públicos ·{" "}
        <Link href="/estado" className="underline underline-offset-4">
          Estado del sistema
        </Link>
      </footer>
    </div>
  );
}
