import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getHealth } from "@/lib/get-health";

export const metadata: Metadata = { title: "Estado · Prospero Codex" };

async function HealthStatus() {
  const { db, lastRun } = await getHealth();
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-sm">
      <dt>Base de datos</dt>
      <dd>{db === "ok" ? "ok" : "error"}</dd>
      <dt>Último run</dt>
      <dd>
        {lastRun
          ? `${lastRun.job} · ${lastRun.status} · ${lastRun.finished_at ?? "en curso"}`
          : "ninguno todavía"}
      </dd>
    </dl>
  );
}

/** SPEC003 / RF5 — System status (moved from the home page). */
export default function StatusPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-8">
      <h1 className="text-2xl font-semibold">Estado del sistema</h1>
      <Suspense fallback={<p className="font-mono text-sm">Comprobando…</p>}>
        <HealthStatus />
      </Suspense>
      <Link href="/" className="text-sm underline underline-offset-4">
        ← Volver al Pulso de la Scene
      </Link>
    </main>
  );
}
