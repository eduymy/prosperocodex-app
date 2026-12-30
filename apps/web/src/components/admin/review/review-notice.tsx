import Link from "next/link";
import type { ReactNode } from "react";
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
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted p-3 text-sm text-foreground">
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
            <Link
              href={`/admin/firmware?editar=${encodeURIComponent(params.fixEntry)}#editar`}
              className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Editar la entrada
            </Link>
          )}
        </div>
      )}
    </>
  );
}
