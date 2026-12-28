import Link from "next/link";
import { SETTINGS_SECTIONS, type SettingsSlug } from "@/lib/admin/nav";
import { cn } from "@/lib/utils";

/** SPEC020 / RF7 — Links between the settings sections. A Server Component: each page says where it is. */
export function SettingsNav({ current }: { current: SettingsSlug }) {
  return (
    <nav aria-label="Apartados de ajustes">
      <ul className="flex flex-wrap gap-1">
        {SETTINGS_SECTIONS.map(([slug, name]) => (
          <li key={slug}>
            <Link
              href={`/admin/ajustes/${slug}`}
              aria-current={slug === current ? "page" : undefined}
              className={cn(
                "flex items-center rounded-md border border-transparent px-2.5 py-1.5 text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                slug === current && "border-input bg-muted font-medium",
              )}
            >
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
