import { ignoreSensitiveCandidate } from "@/app/admin/actions/repos";
import { ApproveForm } from "@/components/admin/repos/approve-form";
import type { Candidate } from "@/components/admin/repos/candidate-data";
import type { RowContext } from "@/components/admin/repos/candidate-list";
import { IgnoreReason } from "@/components/admin/repos/ignore-reason";
import { RowForm } from "@/components/admin/row-actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { sensitiveReason } from "@/lib/admin/candidate-batch";
import { formatDateTime } from "@/lib/admin/format";

/**
 * SPEC031 / RF3 — A sensitive candidate is decided in its own row: everything its card of the queue shows,
 * and the two decisions, in a disclosure that starts closed.
 */
export function SensitiveDecision({ c, here, match, categoryOptions, sensitiveTopics }: { c: Candidate; sensitiveTopics: string[] } & RowContext) {
  return (
    <details>
      <summary data-row-focus className="min-h-6 w-fit cursor-pointer rounded-sm py-0.5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Ver y decidir<span className="sr-only">: {c.full_name}</span>
      </summary>
      <div className="mt-2 flex min-w-0 flex-col gap-3 rounded-lg border p-3 text-sm wrap-anywhere">
        <p className="whitespace-pre-line">{c.description ?? <span className="text-muted-foreground">Sin descripción.</span>}</p>
        <dl className="flex flex-col gap-1">
          {[
            ["Topics", c.topics.join(", ") || "Sin topics"],
            ["Estrellas", c.stars ?? "Sin dato"],
            ["Último push", formatDateTime(c.pushed_at)],
            ["Encontrado por", c.matched_by.join(", ") || "—"],
          ].map(([term, value]) => (
            <div key={term} className="flex flex-wrap gap-x-1.5">
              <dt className="text-muted-foreground">{term}:</dt>
              <dd className="min-w-0">{value}</dd>
            </div>
          ))}
        </dl>
        <p>
          <a href={c.html_url ?? `https://github.com/${c.full_name}`} target="_blank" rel="noopener noreferrer" className="inline-block py-0.5 underline underline-offset-4">
            Ver en GitHub<span aria-hidden> ↗</span>
            <span className="sr-only">: {c.full_name} (se abre en otra pestaña)</span>
          </a>
        </p>
        <p className="font-medium">
          {sensitiveReason(c.matched_by, sensitiveTopics, c.catalog_exception)} Antes de aprobarlo, comprueba que no enlaza juegos ni PKGs.
        </p>
        <div className="border-t pt-3">
          <ApproveForm c={c} here={here} match={match} categoryOptions={categoryOptions} expected={c.state} />
        </div>
        <RowForm
          action={ignoreSensitiveCandidate}
          name="ignoreSensitiveCandidate"
          row={c.id}
          label={c.full_name}
          className="flex flex-wrap items-end gap-2 border-t pt-3"
        >
          {/* Enter in "Otro motivo" presses the first submit button of the form: a disabled one does nothing. */}
          <button type="submit" disabled hidden />
          <input type="hidden" name="id" value={c.id} />
          <input type="hidden" name="return_to" value={here} />
          <IgnoreReason id={`sensitive-${c.id}`} name={c.full_name} />
          <SubmitButton size="sm" variant="outline" pendingText="Ignorando…" aria-label={`Ignorar ${c.full_name}`}>
            Ignorar
          </SubmitButton>
        </RowForm>
      </div>
    </details>
  );
}
