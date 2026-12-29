import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { ThemeSwitch } from "@/components/theme/theme-switch";
import { cn } from "@/lib/utils";

const LINKS = [
  ["/", "Inicio"],
  ["/buscar", "Buscar"],
  ["/alertas", "Alertas"],
  ["/ranking", "Ranking"],
  ["/firmware", "Radar"],
] as const;

export type SiteSection = (typeof LINKS)[number][0];

// `ring-ring` does not reach 3:1 on indigo: the band uses its own ring and offset colours.
const FOCUS =
  "outline-none focus-visible:ring-2 focus-visible:ring-brand-ring focus-visible:ring-offset-2 focus-visible:ring-offset-brand";

/**
 * Shared header of the public pages (SPEC012 / RF4, SPEC022 / RF3): indigo band with the logo and name, the
 * navigation and the theme switch. It has no border, margin or shadow, so a `bg-brand` block placed right
 * under it reads as one piece (SPEC022 / D2, home page).
 * A server component: each page says which section is `current`, so the links need no client JS
 * (`usePathname` would add ~9 KB to the first load). The current link is marked with `aria-current`,
 * a lavender pill and a heavier weight, not colour alone.
 * The `contents` wrapper keeps the header from being a page root: `<ViewTransition>` renames every root and
 * would overwrite `site-header`, so the header would fade and rise with the content.
 */
export function SiteHeader({ current }: { current?: SiteSection }) {
  return (
    <div className="contents">
      <header className="bg-brand text-brand-foreground" style={{ viewTransitionName: "site-header" }}>
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 sm:px-8">
          <Link href="/" className={cn("flex min-h-10 items-center gap-2 rounded-lg font-display text-lg font-bold", FOCUS)}>
            <Logo className="size-7" />
            Prospero Codex
          </Link>
          {/* Under `md` the nav takes its own row as a 5-column grid (always visible, no drawer, no JS); from `md` it sits inline. */}
          <nav aria-label="Principal" className="order-last w-full md:order-none md:ml-auto md:w-auto">
            <ul className="grid grid-cols-5 gap-0.5 rounded-full bg-brand-surface p-1 md:flex">
              {LINKS.map(([href, name]) => (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={href === current ? "page" : undefined}
                    className={cn(
                      "flex min-h-9 items-center justify-center rounded-full text-sm transition-colors focus-visible:relative focus-visible:z-10 max-[360px]:text-[13px] md:px-4",
                      href === current ? "bg-brand-accent font-semibold text-brand-accent-foreground" : "hover:bg-brand-surface",
                      FOCUS,
                    )}
                  >
                    {name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <ThemeSwitch className={cn("hover:bg-brand-surface", FOCUS)} />
        </div>
      </header>
    </div>
  );
}
