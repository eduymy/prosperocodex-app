import Link from "next/link";
import type { AlertType } from "@/lib/alerts";
import type { TypeCount } from "@/lib/alerts-groups";

type Props = { types: TypeCount[]; total: number; active: AlertType | null };

/** Type filter as plain links (`?tipo=`), so it works without JS and with the keyboard. Each says how many alerts it has. */
export function TypeFilter({ types, total, active }: Props) {
  const tabs = [
    { href: "/alertas", label: "Todas", count: total, current: active === null },
    ...types.map((t) => ({ href: `/alertas?tipo=${t.type}`, label: t.label, count: t.count, current: active === t.type })),
  ];
  return (
    <nav aria-label="Filtrar por tipo">
      <ul className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-current={t.current ? "page" : undefined}
              className="flex min-h-9 items-center gap-2 rounded-full border border-field-line bg-field px-3.5 py-0.5 font-medium outline-none hover:bg-field-tint focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-[current]:border-action aria-[current]:bg-action aria-[current]:text-action-foreground aria-[current]:underline aria-[current]:underline-offset-4"
            >
              {t.label}{" "}
              <span className={t.current ? "text-xs tabular-nums" : "text-xs text-muted-foreground tabular-nums"}>{t.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
