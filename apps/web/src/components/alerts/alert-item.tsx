import Link from "next/link";
import { alertFirmware, formatAge, type Alert } from "@/lib/alerts";

const TYPE_STYLES: Record<Alert["type"], string> = {
  warning: "bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-200",
  firmware: "bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-200",
  patch: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200",
  exploit: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200",
  dns: "bg-violet-100 text-violet-900 dark:bg-violet-900/40 dark:text-violet-200",
  new_app: "bg-teal-100 text-teal-900 dark:bg-teal-900/40 dark:text-teal-200",
  release: "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200",
  video: "bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200",
};

type Props = { alert: Alert; now: Date };

/** One alert: type label (text, never only colour), title, source, age and firmware range. */
export function AlertItem({ alert, now }: Props) {
  const fw = alertFirmware(alert);
  return (
    <li className="flex flex-col gap-1 border-b border-neutral-200 py-3 last:border-b-0 dark:border-neutral-800">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${TYPE_STYLES[alert.type]}`}>{alert.label}</span>
        <a
          href={alert.url}
          rel="noopener noreferrer"
          className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
        >
          {alert.title}
        </a>
      </div>
      <p className="text-xs text-neutral-600 dark:text-neutral-400">
        {alert.source} · <time dateTime={alert.publishedAt}>{formatAge(alert.publishedAt, now)}</time>
        {fw && (
          <>
            {" "}
            · Firmware{" "}
            <Link href={fw.href} className="font-mono underline underline-offset-2">
              {fw.text}
            </Link>
          </>
        )}
      </p>
    </li>
  );
}
