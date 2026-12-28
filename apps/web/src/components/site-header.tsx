import Link from "next/link";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { cn } from "@/lib/utils";

const LINKS = [
  ["/", "Inicio"],
  ["/buscar", "Buscar"],
  ["/alertas", "Alertas"],
  ["/ranking", "Ranking"],
  ["/firmware", "Radar"],
] as const;

export type SiteSection = (typeof LINKS)[number][0];

/**
 * Shared header of the public pages (SPEC012 / RF4): site name, navigation and theme switch.
 * A server component: each page says which section is `current`, so the links need no client JS
 * (`usePathname` would add ~9 KB to the first load). The current link is marked with `aria-current`,
 * bold and underlined, not colour alone.
 */
export function SiteHeader({ current }: { current?: SiteSection }) {
  return (
    <header className="border-b" style={{ viewTransitionName: "site-header" }}>
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 sm:px-8">
        <Link href="/" className="rounded-lg text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Prospero Codex
        </Link>
        {/* Under `md` the nav takes its own row as a 5-column grid (always visible, no drawer, no JS); from `md` it sits inline. */}
        <nav aria-label="Principal" className="order-last w-full md:order-none md:w-auto">
          <ul className="grid grid-cols-5 gap-1 md:flex md:items-center">
            {LINKS.map(([href, name]) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={href === current ? "page" : undefined}
                  className={cn(
                    "flex min-h-10 items-center justify-center rounded-lg px-1 text-sm text-muted-foreground max-[360px]:text-[13px] sm:px-3 outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:min-h-9 md:hover:bg-transparent",
                    href === current && "bg-muted font-medium text-foreground underline decoration-2 underline-offset-8 md:bg-transparent",
                  )}
                >
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <ThemeToggle />
      </div>
    </header>
  );
}
