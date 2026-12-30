import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Suspense } from "react";
import { SiteHeader } from "@/components/site-header";
import { DetectedBlock, UnrangedWarning } from "@/components/radar/detected-block";
import { RadarResult } from "@/components/radar/radar-result";
import { getRadarData } from "@/lib/get-radar";
import { buildRadar, buildUnsupported, firmwarePath, normalizeVersion } from "@/lib/radar";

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
      <p role="status" className="text-sm text-muted-foreground">
        No se ha podido cargar el radar ahora mismo. Inténtalo de nuevo en unos minutos.
      </p>
    );
  }
  const radar = buildRadar(fw, data.info, data.entries, data.signals);
  const unsupported = buildUnsupported(fw, data.info.latest_firmware, data.matrix);
  return (
    <div className="flex flex-col gap-6">
      <RadarResult radar={radar} unsupported={unsupported} now={now} />
      {radar.status !== "beyond_latest" && <DetectedBlock fw={fw} />}
    </div>
  );
}

/** SPEC004 / RF6 — Shareable radar for one firmware version (D4). */
export default async function FirmwarePage({ params }: PageProps<"/firmware/[version]">) {
  const raw = decodeURIComponent((await params).version);
  const fw = normalizeVersion(raw);
  if (fw === null) notFound();
  if (fw !== raw) permanentRedirect(firmwarePath(fw)); // canonical URL: /firmware/13.60

  return (
    <>
      <SiteHeader current="/firmware" />
      <main id="contenido" tabIndex={-1} className="wrap-break-word hyphens-auto focus:outline-none mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8">
        <p className="text-sm">
          <Link href="/firmware" className="inline-flex min-h-10 items-center rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
            ← Radar
          </Link>
        </p>
        <header>
          <h1 className="font-display text-3xl font-bold">Firmware {fw}</h1>
          <p className="text-muted-foreground">
            Qué funciona hoy según la matriz verificada. Cada dato enlaza a su fuente.
          </p>
        </header>
        {/* One boundary: on its own, the warning could arrive first and be pushed down by the radar (CLS). */}
        <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando radar…</p>}>
          <Detail fw={fw} />
          <UnrangedWarning />
        </Suspense>
      </main>
    </>
  );
}
