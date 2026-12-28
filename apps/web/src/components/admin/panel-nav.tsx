"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export const SECTIONS = [
  ["/admin", "Resumen"],
  ["/admin/candidatos", "Candidatos"],
  ["/admin/repos", "Repos seguidos"],
  ["/admin/categorias", "Categorías"],
  ["/admin/firmware", "Firmware"],
  ["/admin/descubrimiento", "Descubrimiento"],
  ["/admin/alertas", "Alertas"],
  ["/admin/ranking", "Ranking"],
  ["/admin/busqueda", "Búsqueda"],
  ["/admin/historial", "Historial"],
] as const;

/** Section links with the current one marked (colour + `aria-current`, not colour alone). */
export function PanelNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Secciones del panel">
      <ul className="flex flex-col gap-1">
        {SECTIONS.map(([href, name]) => {
          const active = href === "/admin" ? pathname === href : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center rounded-lg border-l-2 border-transparent px-3 py-2 text-sm outline-none transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  active && "border-sidebar-primary bg-sidebar-accent font-medium text-sidebar-accent-foreground",
                )}
              >
                {name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
