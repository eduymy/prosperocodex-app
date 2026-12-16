import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { logout } from "../actions";
import { getAdminAccess } from "@/lib/admin/auth";
import { secondary } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Panel · Prospero Codex", robots: { index: false } };
// Every admin page reads the session per request: let navigations block on the server.
export const instant = false;

const SECTIONS = [
  ["/admin", "Resumen"],
  ["/admin/candidatos", "Candidatos"],
  ["/admin/repos", "Repos seguidos"],
  ["/admin/firmware", "Firmware"],
  ["/admin/descubrimiento", "Descubrimiento"],
  ["/admin/alertas", "Alertas"],
  ["/admin/ranking", "Ranking"],
  ["/admin/historial", "Historial"],
] as const;

async function Session() {
  const access = await getAdminAccess();
  if (access.status === "anonymous") return null;
  return (
    <form action={logout} className="flex items-center gap-3 text-sm">
      <span className="text-neutral-600 dark:text-neutral-300">{access.email}</span>
      <button className={secondary}>Cerrar sesión</button>
    </form>
  );
}

/** SPEC006 / RF11 — Admin panel chrome: sections, signed-in user and sign out. */
export default function PanelLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-4 dark:border-neutral-800">
        <div>
          <p className="text-xl font-semibold">Panel de administración</p>
          <Link href="/" className="text-sm underline underline-offset-4">
            ← Pulso de la Scene
          </Link>
        </div>
        <Suspense fallback={null}>
          <Session />
        </Suspense>
      </header>
      <nav aria-label="Secciones del panel">
        <ul className="flex flex-wrap gap-2">
          {SECTIONS.map(([href, name]) => (
            <li key={href}>
              <Link
                href={href}
                className="inline-block rounded-full border border-neutral-300 px-3 py-1 text-sm hover:border-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 dark:border-neutral-700"
              >
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <main className="flex flex-1 flex-col gap-6">{children}</main>
    </div>
  );
}
