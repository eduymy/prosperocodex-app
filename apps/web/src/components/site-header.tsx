import Link from "next/link";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { cn } from "@/lib/utils";

const LINKS = [
  ["/", "Inicio"],
  ["/buscar", "Buscar"],
  ["/alertas", "Alertas"],
  ["/estado", "Estado"],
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
    <header className="border-b">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-8">
        <Link href="/" className="rounded-lg text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Prospero Codex
        </Link>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          <nav aria-label="Principal">
            <ul className="flex items-center gap-1">
              {LINKS.map(([href, name]) => (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={href === current ? "page" : undefined}
                    className={cn(
                      "inline-flex min-h-9 items-center rounded-lg px-3 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                      href === current && "font-medium text-foreground underline decoration-2 underline-offset-8",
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
      </div>
    </header>
  );
}
