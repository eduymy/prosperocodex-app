import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Props = {
  id: string;
  title: string;
  /** Section the card previews and its link label ("Ver todas"). */
  href: string;
  linkLabel: string;
  children: ReactNode;
  className?: string;
};

/** Section card of the home page: heading, a preview of the section and a clear link to it. */
export function HomeCard({ id, title, href, linkLabel, children, className }: Props) {
  return (
    <section
      aria-labelledby={id}
      className={cn("flex h-full flex-col gap-4 rounded-xl border bg-card p-4 text-card-foreground sm:p-5", className)}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={id} className="text-xl font-semibold">
          {title}
        </h2>
        <Link
          href={href}
          className="rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {linkLabel} <span aria-hidden>→</span>
        </Link>
      </div>
      {children}
    </section>
  );
}
