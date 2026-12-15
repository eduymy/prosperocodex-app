import { Suspense } from "react";
import { getHealth } from "@/lib/get-health";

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

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-8">
      <h1 className="text-2xl font-semibold">Prospero Codex</h1>
      <p>Base de conocimiento de la scene de PS5. Estado del sistema:</p>
      <Suspense fallback={<p className="font-mono text-sm">Comprobando…</p>}>
        <HealthStatus />
      </Suspense>
    </main>
  );
}
