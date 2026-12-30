import type { ReactNode } from "react";
import { EntryEdit } from "@/components/admin/firmware/entry-edit";
import type { ReviewQueue } from "@/components/admin/review/queue";
import { SubmitButton } from "@/components/ui/submit-button";
import { undoFields, type ReturnSlug, type ReviewParams } from "@/lib/admin/review";

/** SPEC020 / RF3 — What was done, with "Deshacer" (POST) or the link to the entry that corrects it. */
export function ReviewNotice({
  queue,
  params,
  returnTo,
  children,
}: {
  queue: { slug: ReturnSlug; undo?: ReviewQueue["undo"] };
  params: ReviewParams;
  returnTo: string;
  /** More about what was done, inside the same notice. */
  children?: ReactNode;
}) {
  const undoAction = params.undo ? queue.undo?.[params.undo.kind] : undefined;
  return (
    <>
      {params.error && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-foreground">
          ✗ {params.error}
        </p>
      )}
      {params.ok && (
        // Announced by ReviewFocus, so no live role here.
        // Once "Editar la entrada" has saved, what it says takes the place of what was said before: one outcome.
        // Keyed: the page stays mounted from one item to the next, and what was saved for one must not hide the next.
        <div key={`${params.ok}|${params.fixEntry}`} className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted p-3 text-sm text-foreground [&:has([data-saved-note]:not(:empty))>p]:hidden [&_[data-saved-note]]:order-first [&_[data-saved-note]]:border-0 [&_[data-saved-note]]:p-0">
          <p>✓ {params.ok}</p>
          {children}
          {params.undo && undoAction && (
            <form action={undoAction}>
              {undoFields(params.undo).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              <input type="hidden" name="queue" value={queue.slug} />
              <input type="hidden" name="return_to" value={returnTo} />
              <SubmitButton size="sm" variant="outline" pendingText="Deshaciendo…">
                Deshacer
              </SubmitButton>
            </form>
          )}
          {params.fixEntry && (
            <EntryEdit
              id={params.fixEntry}
              name="la entrada"
              href={`/admin/firmware?editar=${encodeURIComponent(params.fixEntry)}#editar`}
              className="rounded-sm py-0.5 underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Editar la entrada
            </EntryEdit>
          )}
        </div>
      )}
    </>
  );
}
