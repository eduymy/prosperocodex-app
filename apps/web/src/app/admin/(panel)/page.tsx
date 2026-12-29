import { cache, Suspense, type ReactNode } from "react";
import { AdminGate } from "@/components/admin/gate";
import { StatusLine } from "@/components/admin/inbox/status-line";
import { LauncherLine } from "@/components/admin/inbox/launcher-line";
import { InboxTasks } from "@/components/admin/inbox/tasks";
import { InboxWarnings } from "@/components/admin/inbox/warnings";
import { getAdminAccess } from "@/lib/admin/auth";

const adminAccess = cache(getAdminAccess);

async function AdminOnly({ children }: { children: ReactNode }) {
  return (await adminAccess()).status === "admin" ? children : null;
}

/** SPEC020 / RF2 — Inbox: what has to be reviewed, what is failing and the status of the system. */
export default function AdminHome() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Inicio</h1>
      {/* Says it once when the user is signed in but is not an admin. */}
      <Suspense fallback={null}>
        <AdminGate>{() => null}</AdminGate>
      </Suspense>
      {/* One boundary for the whole inbox: the status block has no fixed height, so showing it on its own
          would push "Pendiente" down. Everything is inserted at once and nothing moves. */}
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminOnly>
          <div className="flex flex-col gap-2">
            <StatusLine />
            <LauncherLine />
          </div>
          <section aria-labelledby="pendiente" className="flex flex-col gap-3">
            <h2 id="pendiente" className="text-lg font-semibold">
              Pendiente
            </h2>
            <InboxTasks />
          </section>
          <InboxWarnings />
        </AdminOnly>
      </Suspense>
    </>
  );
}
