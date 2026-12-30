"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { isSectionActive, SECTIONS } from "@/lib/admin/nav";
import { cn } from "@/lib/utils";

/**
 * A section is shown once its page is ready (some do not stream, SPEC031), so the pressed link says it is on
 * its way. Delayed, not to flash on a fast one.
 */
function Pending() {
  const { pending } = useLinkStatus();
  return (
    <span role="status" className="ml-auto pl-2 text-xs font-normal">
      {pending && <span className="animate-in delay-150 duration-150 fade-in-0 fill-mode-backwards">Cargando…</span>}
    </span>
  );
}

/** Section links with the current one marked (colour + `aria-current`, not colour alone). */
export function PanelNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Secciones del panel">
      <ul className="flex flex-col gap-1">
        {SECTIONS.map(([href, name]) => {
          const active = isSectionActive(href, pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                // Only for the page already shown: going elsewhere, the drawer stays until it arrives.
                onClick={pathname === href ? onNavigate : undefined}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center rounded-lg border-l-2 border-transparent px-3 py-2 text-sm outline-none transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  active && "border-sidebar-primary bg-sidebar-accent font-medium text-sidebar-accent-foreground",
                )}
              >
                {name}
                <Pending />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
