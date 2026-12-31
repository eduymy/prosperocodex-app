import Link from "next/link";
import { createElement } from "react";
import { TONE_CLASSES } from "@/components/status-badge";
import { alertTone, alertTypeIcon } from "@/lib/alert-type-icons";
import type { AlertType } from "@/lib/alerts";
import type { TypeCount } from "@/lib/alerts-groups";

type Props = { types: TypeCount[]; total: number; active: AlertType | null };

/** Type filter as plain links (`?tipo=`), so it works without JS and with the keyboard. Each says how many alerts it has. */
export function TypeFilter({ types, total, active }: Props) {
  const tabs = [
    { href: "/alertas", label: "Todas", count: total, current: active === null, mark: null },
    ...types.map((t) => ({ href: `/alertas?tipo=${t.type}`, label: t.label, count: t.count, current: active === t.type, mark: t })),
  ];
  return (
    <nav aria-label="Filtrar por tipo">
      {/* Two columns on a phone: with one pill per line, eleven types would push the alerts off the screen. */}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(8.5rem,100%),1fr))] gap-2 sm:flex sm:flex-wrap">
        {tabs.map((t) => (
          // A long name (they are free text) takes the whole row instead of breaking its words.
          <li key={t.href} className={t.label.length > 24 ? "col-span-full min-w-0 sm:max-w-full" : "min-w-0 sm:max-w-full"}>
            <Link
              href={t.href}
              aria-current={t.current ? "page" : undefined}
              className="flex h-full min-h-9 items-center gap-1.5 rounded-2xl leading-tight sm:rounded-full border border-field-line bg-field px-2.5 py-1 text-sm font-medium wrap-break-word sm:gap-2 sm:px-3.5 sm:text-base outline-none hover:bg-field-tint focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-[current]:border-action aria-[current]:bg-action aria-[current]:text-action-foreground aria-[current]:underline aria-[current]:underline-offset-4"
            >
              {t.mark && (
                // Its own background, so the tone reads the same in the pressed filter.
                <span aria-hidden className={`-ml-1.5 flex size-5 shrink-0 items-center justify-center rounded-full border sm:size-6 ${TONE_CLASSES[alertTone(t.mark.tone)]}`}>
                  {createElement(alertTypeIcon(t.mark.icon), { className: "size-3 sm:size-3.5" })}
                </span>
              )}
              {t.label}{" "}
              <span className={t.current ? "text-xs tabular-nums" : "text-xs text-muted-foreground tabular-nums"}>{t.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
