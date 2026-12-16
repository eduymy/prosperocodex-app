import Link from "next/link";
import type { AlertType } from "@/lib/alerts";

type Props = { types: { type: AlertType; label: string }[]; active: AlertType | null };

/** Type filter as plain links (`?tipo=`), so it works without JS and with the keyboard. */
export function TypeFilter({ types, active }: Props) {
  const tabs = [
    { href: "/alertas", label: "Todas", current: active === null },
    ...types.map((t) => ({ href: `/alertas?tipo=${t.type}`, label: t.label, current: active === t.type })),
  ];
  return (
    <nav aria-label="Filtrar por tipo">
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
