import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import type { AlertType } from "@/lib/alerts";
import { cn } from "@/lib/utils";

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
              className={cn(
                buttonVariants({ variant: t.current ? "default" : "outline", size: "lg" }),
                "rounded-full px-3.5",
                t.current && "underline underline-offset-4",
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
