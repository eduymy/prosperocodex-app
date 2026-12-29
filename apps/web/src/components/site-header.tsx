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
 * It stays at the top while scrolling (SPEC022 / D10). Under `md` only the row of the menu does: the negative
 * `top` is the height of the logo row. Not on very low windows (a phone lying down), where it would eat the page.
 * A server component: each page says which section is `current`, so the links need no client JS
 * (`usePathname` would add ~9 KB to the first load). The current link is marked with `aria-current`,
 * a lavender pill and a heavier weight, not colour alone.
 * The `contents` wrapper keeps the header from being a page root: `<ViewTransition>` renames every root and
 * would overwrite `site-header`, so the header would fade and rise with the content.
 * The lavender pill slides between sections with the page transition (SPEC022 / D9, CSS in `globals.css`): it
 * is its own named layer (`nav-pill`), over the header, which keeps the translucent background of the menu,
 * and under the texts. Each label is a named layer too (`nav-label` for the current link, `nav-text-*` with
 * the class `nav-text` for the others), so it can change colour at its own moment without sliding.
 */
export function SiteHeader({ current }: { current?: SiteSection }) {
  return (
    <div className="contents">
      <header
        data-site-header
        className="z-40 bg-brand text-brand-foreground [@media(min-height:30rem)]:sticky [@media(min-height:30rem)]:-top-[3.25rem] md:[@media(min-height:30rem)]:top-0"
        style={{ viewTransitionName: "site-header" }}
      >
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 sm:px-8">
          <Link href="/" className={cn("flex min-h-10 items-center gap-2 rounded-lg font-display text-lg font-bold", FOCUS)}>
            <Logo className="size-7" />
            Prospero Codex
          </Link>
          {/* Under `md` the nav takes its own row (always visible, no drawer, no JS); from `md` it sits inline. The pills are as
              wide as their text plus an equal share of the free space, and wrap instead of overlapping with large text (1.4.4). */}
          <nav aria-label="Principal" className="order-last w-full rounded-[1.375rem] bg-brand-surface md:order-none md:ml-auto md:w-auto">
            <ul className="flex flex-wrap gap-0.5 p-1 md:flex-nowrap">
              {LINKS.map(([href, name]) => (
                <li key={href} className="flex-auto md:flex-none">
                  <Link
                    href={href}
                    aria-current={href === current ? "page" : undefined}
                    className={cn(
                      "flex min-h-9 items-center justify-center rounded-full px-0.5 text-sm transition-colors focus-visible:relative focus-visible:z-10 max-[360px]:text-[0.8125rem] md:px-4",
                      href === current ? "relative isolate font-semibold text-brand-accent-foreground" : "hover:bg-brand-surface",
                      FOCUS,
                    )}
                  >
                    {href === current && (
                      <span
                        aria-hidden
                        className="absolute inset-0 -z-10 rounded-full bg-brand-accent"
                        style={{ viewTransitionName: "nav-pill" }}
                      />
                    )}
                    <span
                      style={
                        href === current
                          ? { viewTransitionName: "nav-label" }
                          : { viewTransitionName: `nav-text-${href.slice(1) || "inicio"}`, viewTransitionClass: "nav-text" }
                      }
                    >
                      {name}
                    </span>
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
