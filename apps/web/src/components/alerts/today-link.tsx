"use client";

import { ArrowDown } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";

const TODAY_ID = "hoy";

/** Opens the groups of today's section that hold news of today: closed, they would hide what the link promises. */
function openToday(): HTMLElement | null {
  const section = document.getElementById(TODAY_ID);
  section?.querySelectorAll<HTMLDetailsElement>("details[data-today]").forEach((d) => {
    d.open = true;
  });
  return section;
}

/** The line of today's news as a link to its day (SPEC026 / D7). With a filter on, the day is in the page without it. */
export function TodayLink({ filtered, className, children }: { filtered: boolean; className?: string; children: ReactNode }) {
  const content = (
    <>
      {children}
      <ArrowDown aria-hidden className="size-4 shrink-0" />
    </>
  );
  if (filtered) {
    return (
      <Link href={`/alertas#${TODAY_ID}`} className={className}>
        {content}
      </Link>
    );
  }
  return (
    <a href={`#${TODAY_ID}`} onClick={openToday} className={className}>
      {content}
    </a>
  );
}

/** Today's section. The list streams in, so on arriving with `#hoy` the browser may not have found it yet. */
export function TodaySection({ children, ...props }: { "aria-labelledby": string; className?: string; children: ReactNode }) {
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || window.location.hash !== `#${TODAY_ID}`) return;
    arrived.current = true;
    openToday()?.scrollIntoView();
  }, []);
  return (
    <section id={TODAY_ID} {...props}>
      {children}
    </section>
  );
}
