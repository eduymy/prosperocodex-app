import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Suspense } from "react";
import { RadarResult } from "@/components/radar/radar-result";
import { getRadarData } from "@/lib/get-radar";
import { buildRadar, firmwarePath, normalizeVersion } from "@/lib/radar";

// The heading reads `params` outside <Suspense>; that only blocks on the URL (no I/O) and the
// radar data still streams. Real 404/308 statuses come from src/proxy.ts, because this page is
// served from a prerendered shell; the checks below are a fallback for client navigations.
export const instant = false;

export async function generateMetadata({ params }: PageProps<"/firmware/[version]">): Promise<Metadata> {
  const fw = normalizeVersion(decodeURIComponent((await params).version));
  return { title: fw ? `Firmware ${fw} · Prospero Codex` : "Prospero Codex" };
}

async function Detail({ fw }: { fw: string }) {
  const data = await getRadarData(fw);
  await io(); // relative dates are computed per request
  const now = new Date();
  if (!data.ok || data.info === null) {
    return (
      <p role="status" className="text-sm text-neutral-600 dark:text-neutral-300">
        No se ha podido cargar el radar ahora mismo. Inténtalo de nuevo en unos minutos.
      </p>
    );
  }
  return <RadarResult radar={buildRadar(fw, data.info, data.entries, data.signals)} now={now} />;
}

/** SPEC004 / RF6 — Shareable radar for one firmware version (D4). */
export default async function FirmwarePage({ params }: PageProps<"/firmware/[version]">) {
  const raw = decodeURIComponent((await params).version);
  const fw = normalizeVersion(raw);
  if (fw === null) notFound();
  if (fw !== raw) permanentRedirect(firmwarePath(fw)); // canonical URL: /firmware/13.60

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8">
      <nav className="text-sm">
        <Link href={`/?fw=${fw}`} className="underline underline-offset-4">
          ← Pulso de la Scene
        </Link>
      </nav>
      <header>
        <h1 className="text-3xl font-semibold">Firmware {fw}</h1>
        <p className="text-neutral-600 dark:text-neutral-300">
          Qué funciona hoy según la matriz verificada. Cada dato enlaza a su fuente.
        </p>
      </header>
      <Suspense fallback={<p className="text-sm text-neutral-500">Cargando radar…</p>}>
        <Detail fw={fw} />
      </Suspense>
    </main>
  );
}
