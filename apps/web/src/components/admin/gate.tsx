import type { ReactNode } from "react";
import type { AdminAccess } from "@/lib/admin/access";
import { getAdminAccess } from "@/lib/admin/auth";
import { logout } from "@/app/admin/actions/session";
import { SubmitButton } from "@/components/ui/submit-button";

type Admin = Extract<AdminAccess, { status: "admin" }>;

/**
 * SPEC006 / RF2 — Renders `children` only for an admin. A signed-in user without admin rights
 * gets "No tienes acceso al panel" (and RLS would reject any write anyway).
 */
export async function AdminGate({ children }: { children: (admin: Admin) => ReactNode | Promise<ReactNode> }) {
  const access = await getAdminAccess();
  if (access.status === "admin") return <>{await children(access)}</>;
  return (
    <div role="alert" className="flex flex-col gap-3">
      <p className="font-medium">No tienes acceso al panel.</p>
      {access.status === "forbidden" && (
        <form action={logout}>
          <p className="mb-2 text-sm">Has entrado como {access.email}, que no es administrador.</p>
          <SubmitButton variant="outline" pendingText="Cerrando sesión…">
            Cerrar sesión
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
