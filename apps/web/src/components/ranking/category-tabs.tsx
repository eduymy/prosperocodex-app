import Link from "next/link";
import { rankingHref, type CategoryTab } from "@/lib/ranking";
import { cn } from "@/lib/utils";

type Props = {
  tabs: CategoryTab[];
  active: string | null;
  /** Page that carries the filter: `/ranking` (default) or `/` while the home still lists the ranking. */
  basePath?: string;
};

/** Category filter as plain links (`?categoria=`), so it works without JS and with the keyboard. */
export function CategoryTabs({ tabs: categoryTabs, active, basePath = "/ranking" }: Props) {
  const tabs: { href: string; label: string; current: boolean }[] = [
    { href: rankingHref(null, basePath), label: "Todas", current: active === null },
    ...categoryTabs.map((c) => ({
      href: rankingHref(c.slug, basePath),
      label: c.label,
      current: active === c.slug,
    })),
  ];

  return (
    <nav aria-label="Filtrar por categoría">
      <ul className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-current={t.current ? "page" : undefined}
              className={cn(
                "inline-block rounded-full border px-3 py-1 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                t.current
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-input hover:bg-muted",
              )}
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
