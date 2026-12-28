import Link from "next/link";
import type { ReviewEntry } from "@/components/admin/review/queue";
import { countQueues, REVIEW_QUEUES } from "@/components/admin/review/registry";
import { ReviewFocus } from "@/components/admin/review/review-focus";
import { ReviewNotice } from "@/components/admin/review/review-notice";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { nextQueue, parseReviewParams, QUEUE_SLUGS, queuePath, reviewHref, reviewView, skipHref, type QueueSlug } from "@/lib/admin/review";
import { readQueueDraft } from "@/lib/admin/queue-draft";
import { getAdminSupabase } from "@/lib/admin/supabase";

const HEADING_ID = "review-item";
const HEADING = "rounded-sm text-xl font-semibold break-words outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** SPEC020 / RF3 — One pending item at a time, or the summary when the pass is over. */
export async function ReviewScreen({ slug, searchParams }: { slug: QueueSlug; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = parseReviewParams(await searchParams);
  const queue = REVIEW_QUEUES[slug];
  const supabase = await getAdminSupabase();
  let entries: ReviewEntry[];
  try {
    entries = await queue.load(supabase);
  } catch {
    return <p role="alert">No se ha podido cargar la cola. Inténtalo de nuevo.</p>;
  }
  const keys = entries.map((e) => e.key);
  const view = reviewView(keys, params);
  const entry = view.index === null ? null : entries[view.index];
  const returnTo = reviewHref(slug, { pos: view.index ?? params.pos, item: entry?.key, done: params.done });

  // A rejected field takes the focus and shows its error: then the notice on top would say it twice.
  const kept = entry && params.error ? await readQueueDraft(entry.key) : null;
  const draft = kept?.error === params.error ? kept : null;

  const left = view.remaining === 1 ? "Queda 1" : `Quedan ${view.remaining}`;
  const skipped = view.skipped === 1 ? "1 saltado" : `${view.skipped} saltados`;
  // A failed action already says why the item is gone: one notice, not two.
  const gone = view.missing && !params.error;
  const message = [params.ok, gone ? "Ese elemento ya no está pendiente." : null, entry ? `${left}.` : null].filter(Boolean).join(" ");

  return (
    <div className="flex flex-col gap-3">
      <ReviewFocus
        headingId={HEADING_ID}
        token={JSON.stringify([entry?.key ?? null, params.ok, params.error, view.index, draft?.values?._try])}
        move={params.moveFocus}
        message={message}
      />
      <ReviewNotice queue={queue} params={draft?.field ? { ...params, error: null } : params} returnTo={returnTo} />
      {gone && (
        <p className="rounded-lg border border-warning-foreground p-3 text-sm">
          Ese elemento ya no está pendiente: otro cambio lo ha resuelto. {entry ? "Se muestra el siguiente." : ""}
        </p>
      )}
      {entry && view.index !== null ? (
        <>
          <p className="text-sm text-muted-foreground">
            {left}
            {view.skipped > 0 && ` · ${skipped}`}
          </p>
          {/* Keyed by item so that no typed value or open block carries over to the next one. */}
          <article key={entry.key} aria-labelledby={HEADING_ID} className="flex flex-col gap-4">
            <h2 id={HEADING_ID} tabIndex={-1} className={HEADING}>
              {entry.title}
            </h2>
            <Card>
              <CardContent className="flex flex-col gap-4">{entry.render({ queue: slug, returnTo, draft })}</CardContent>
            </Card>
          </article>
          <div>
            <Button asChild variant="ghost">
              <Link href={skipHref(slug, keys, view.index, params.done)}>
                Saltar<span className="sr-only"> {entry.title}</span> →
              </Link>
            </Button>
          </div>
        </>
      ) : (
        <Summary slug={slug} first={keys[0]} skippedCount={view.skipped} done={params.done} />
      )}
    </div>
  );
}

async function Summary({ slug, first, skippedCount, done }: { slug: QueueSlug; first: string | undefined; skippedCount: number; done: number }) {
  const supabase = await getAdminSupabase();
  const counts = await countQueues(
    supabase,
    QUEUE_SLUGS.filter((s) => s !== slug),
  );
  const next = nextQueue(slug, counts);
  return (
    <section aria-labelledby={HEADING_ID} className="flex flex-col items-start gap-3">
      <h2 id={HEADING_ID} tabIndex={-1} className={HEADING}>
        {skippedCount > 0 ? "Has llegado al final de la cola" : "No queda nada pendiente aquí"}
      </h2>
      {done > 0 && <p className="text-sm">{done === 1 ? "Has resuelto 1 elemento." : `Has resuelto ${done} elementos.`}</p>}
      {skippedCount > 0 && (
        <>
          <p className="text-sm">{skippedCount === 1 ? "Has saltado 1, que sigue pendiente." : `Has saltado ${skippedCount}, que siguen pendientes.`}</p>
          <Button asChild variant="outline">
            <Link href={reviewHref(slug, { pos: 0, item: first, done })}>Volver a lo saltado</Link>
          </Button>
        </>
      )}
      {next ? (
        <Button asChild>
          <Link href={queuePath(next)}>
            Siguiente: {REVIEW_QUEUES[next].title} ({counts[next]}) →
          </Link>
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">
          {Object.values(counts).includes(null) ? "No se han podido contar las demás colas." : "No hay pendientes en las demás colas."}
        </p>
      )}
      <Link href="/admin" className="rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Volver al inicio
      </Link>
    </section>
  );
}
