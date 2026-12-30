import Link from "next/link";
import { rankingHref } from "@/lib/ranking";
import { PagerFocus } from "./pager-focus";

const LINK =
  "inline-flex min-h-10 items-center rounded-full border border-input px-3 sm:px-4 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/** SPEC030 / D11 — "Anterior" and "Siguiente" as plain links that land on the list, not on the top of the page. */
export function RankingPager({ category, page, pages }: { category: string | null; page: number; pages: number }) {
  if (pages <= 1) return null;
  const href = (p: number) => `${rankingHref(category, "/ranking", p)}#top-apps`;
  return (
    <PagerFocus target="top-apps" page={page}>
    <nav aria-label="Páginas del ranking" className="flex flex-wrap items-center gap-2 sm:gap-3">
      {page > 1 && (
        <Link href={href(page - 1)} rel="prev" className={LINK}>
          <span aria-hidden>←&nbsp;</span>Anterior
        </Link>
      )}
      <span className="text-sm text-muted-foreground tabular-nums">
        <span className="max-[24rem]:sr-only">Página </span>
        {page} de {pages}
      </span>
      {page < pages && (
        <Link href={href(page + 1)} rel="next" className={LINK}>
          Siguiente<span aria-hidden>&nbsp;→</span>
        </Link>
      )}
    </nav>
    </PagerFocus>
  );
}
