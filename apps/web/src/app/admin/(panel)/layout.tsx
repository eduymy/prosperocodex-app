import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { logout } from "../actions/session";
import { HashAnchor } from "@/components/admin/hash-anchor";
import { MobileNav } from "@/components/admin/mobile-nav";
import { PanelNav } from "@/components/admin/panel-nav";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { SubmitButton } from "@/components/ui/submit-button";
import { getAdminAccess } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Panel · Prospero Codex", robots: { index: false } };
// Every admin page reads the session per request: let navigations block on the server.
export const instant = false;

async function Session() {
  const access = await getAdminAccess();
  if (access.status === "anonymous") return null;
  return (
    <form action={logout} className="flex items-center gap-3 text-sm">
      <span className="hidden text-muted-foreground sm:inline">{access.email}</span>
      <SubmitButton variant="outline" pendingText="Saliendo…">
        Cerrar sesión
      </SubmitButton>
    </form>
  );
}

/** SPEC006 / RF11 — Admin panel chrome: side menu, signed-in user and sign out. */
export default function PanelLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1">
      <Suspense fallback={null}>
        <HashAnchor />
      </Suspense>
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col gap-6 border-r bg-sidebar p-4 text-sidebar-foreground md:flex">
        <p className="flex items-center gap-2 px-3 text-base font-semibold">
          <Logo className="size-6" />
          Panel de administración
        </p>
        <PanelNav />
        <div className="mt-auto flex flex-col items-start gap-3 px-3">
          <ThemeToggle />
          <Link href="/" className="text-sm underline underline-offset-4">
            ← Sitio público
          </Link>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center gap-3 border-b px-4 sm:px-8">
          <MobileNav />
          <p className="flex items-center gap-2 font-semibold md:hidden">
            <Logo className="size-6" />
            Panel
          </p>
          <div className="ml-auto">
            <Suspense fallback={null}>
              <Session />
            </Suspense>
          </div>
        </header>
        <main id="contenido" tabIndex={-1} className="focus:outline-none mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
