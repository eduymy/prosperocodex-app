import Link from "next/link";
import { CATEGORY_LABELS, type Category } from "@/lib/ranking";

type Props = { categories: Category[]; active: Category | null };

/** Category filter as plain links (`?categoria=`), so it works without JS and with the keyboard. */
export function CategoryTabs({ categories, active }: Props) {
  const tabs: { href: string; label: string; current: boolean }[] = [
    { href: "/", label: "Todas", current: active === null },
    ...categories.map((c) => ({
      href: `/?categoria=${c}`,
      label: CATEGORY_LABELS[c],
      current: active === c,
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
              className={
                "inline-block rounded-full border px-3 py-1 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 " +
                (t.current
                  ? "border-sky-700 bg-sky-700 text-white dark:border-sky-400 dark:bg-sky-400 dark:text-neutral-950"
                  : "border-neutral-300 hover:border-neutral-500 dark:border-neutral-700 dark:hover:border-neutral-400")
              }
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
