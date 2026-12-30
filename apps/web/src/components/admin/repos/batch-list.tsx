import { TriangleAlert } from "lucide-react";
import { randomUUID } from "node:crypto";
import { decideCandidates } from "@/app/admin/actions/repos";
import { BatchBar } from "@/components/admin/repos/batch-bar";
import { CandidateSearch, loadCandidates, OutOfRange, Pager, type Candidate, type ListParams } from "@/components/admin/repos/candidate-data";
import { readBatchReport } from "@/components/admin/repos/batch-report";
import { IgnoreReason } from "@/components/admin/repos/ignore-reason";
import { SensitiveDecision } from "@/components/admin/repos/sensitive-decision";
import { RowList, RowNote } from "@/components/admin/row-actions";
import { TONE_CLASSES } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { BATCH_PAGE_SIZE, categoryField, heldReasonText, LURE_WARNING } from "@/lib/admin/candidate-batch";
import { formatDate } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { preselectedSlug, suggestionText } from "@/lib/category-suggestion";

const FORM = "candidate-batch";
const CHECKBOX = "size-6 shrink-0 accent-action focus-visible:outline-2 focus-visible:outline-offset-2";

/** Name, warnings, description and activity of a candidate. */
function About({ c, held, minStars }: { c: Candidate; held: boolean; minStars: number | null }) {
  const slash = c.full_name.indexOf("/") + 1;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5 wrap-anywhere">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <a href={c.html_url ?? `https://github.com/${c.full_name}`} target="_blank" rel="noopener noreferrer" className="min-w-0 py-0.5 font-medium underline underline-offset-4">
          <span className="font-normal text-muted-foreground">{c.full_name.slice(0, slash)}</span>
          {c.full_name.slice(slash)}
          <span className="sr-only"> (se abre en otra pestaña)</span>
        </a>
        {c.sensitive && (
          <Badge className={TONE_CLASSES.warning}>
            <TriangleAlert aria-hidden />
            Sensible
          </Badge>
        )}
        {/* A lure already says why it waits, in the warning below. */}
        {held && c.held_reason !== "lure" && (
          <Badge variant="outline" className="h-auto whitespace-normal">
            <span className="sr-only">En espera por: </span>
            {heldReasonText(c.held_reason, minStars)}
          </Badge>
        )}
      </div>
      {c.held_reason === "lure" && (
        <p className="flex items-start gap-1.5 text-sm font-medium text-warning-foreground">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{LURE_WARNING}</span>
        </p>
      )}
      {/* An open sensitive one shows it whole inside. */}
      <p className="line-clamp-2 text-sm group-has-[details[open]]/row:hidden" title={c.description ?? undefined}>
        {c.description ?? <span className="text-muted-foreground">Sin descripción.</span>}
      </p>
      <p className="flex gap-1 text-xs text-muted-foreground">
        <span className="shrink-0">
          ★ {c.stars ?? "sin dato"} <span className="sr-only">estrellas </span>· cambio {formatDate(c.pushed_at)} ·
        </span>
        <span className="truncate" title={c.matched_by.join(", ")}>
          <span className="sr-only">encontrado por </span>
          {c.matched_by.join(", ") || "—"}
        </span>
      </p>
    </div>
  );
}

/**
 * SPEC030 / D3, RF2, RF3 — Bulk list of the pending or held candidates, 25 per page. Sensitive ones
 * have no checkbox: they sort first, in their own list, and each one is decided on its own.
 */
export async function BatchList({ state, params }: { state: "pending" | "held"; params: ListParams }) {
  const list = await loadCandidates(state, params, BATCH_PAGE_SIZE);
  if (!list) return <p role="alert">No se han podido cargar los candidatos.</p>;
  const { rows, total, here, matches, categoryOptions } = list;
  const held = state === "held";

  let minStars: number | null = null;
  if (held) {
    const supabase = await getAdminSupabase();
    const { data } = await supabase.from("github_discovery_settings").select("queue_min_stars").eq("id", 1).maybeSingle();
    minStars = (data as { queue_min_stars: number } | null)?.queue_min_stars ?? null;
  }
  // What was ticked and chosen, when the last batch left something undone.
  const report = await readBatchReport(params.lote);
  const keep = report?.keep;

  const sensitive = rows.filter((c) => c.sensitive);
  const batch = rows.filter((c) => !c.sensitive);
  const offered = categoryOptions.map((o) => o.slug);

  // The topics of the sensitive groups, to say why each one is marked.
  let sensitiveTopics: string[] = [];
  if (sensitive.length > 0) {
    const supabase = await getAdminSupabase();
    const { data } = await supabase.from("github_topic_groups").select("topics").eq("sensitive", true);
    sensitiveTopics = ((data ?? []) as { topics: string[] }[]).flatMap((g) => g.topics);
  }

  return (
    <div className="flex flex-col gap-4">
      <CandidateSearch state={state} q={list.q} />
      <OutOfRange list={list} />
      <p id="candidatos-lista" className="rounded-sm text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {total === 1 ? "1 candidato" : `${total} candidatos`}
        {held
          ? `. No cuentan como pendientes: entran solos en la cola ${minStars === null ? "al llegar al mínimo de estrellas" : `al llegar a ${minStars} estrellas`}, salvo los posibles cebos.`
          : ". Marca varios para aprobarlos o ignorarlos a la vez; revisa la categoría de cada uno."}
      </p>

      {rows.length === 0 && <p className="text-sm text-muted-foreground">No hay candidatos en esta vista.</p>}

      {/* Outside the condition: what was done with the last one is still said once it is gone. */}
      <RowList stamp={randomUUID()} headingId="candidatos-lista">
        {sensitive.length > 0 && (
          <section aria-labelledby="sensibles" className="flex flex-col gap-2">
            <h3 id="sensibles" className="text-base font-semibold">
              Sensibles: se deciden de uno en uno
            </h3>
            <p className="text-sm text-muted-foreground">Antes de aprobarlos, comprueba que no enlazan juegos ni PKGs.</p>
            <ul className="flex flex-col border-t">
              {sensitive.map((c) => (
                <li key={c.id} data-row={c.id} className="group/row flex flex-col gap-2 border-b py-3">
                  <RowNote row={c.id} at="start" />
                  <About c={c} held={held} minStars={minStars} />
                  <SensitiveDecision
                    c={c}
                    here={here}
                    match={matches.get(c.id) ?? null}
                    categoryOptions={categoryOptions}
                    sensitiveTopics={sensitiveTopics}
                  />
                  <RowNote row={c.id} at="end" />
                </li>
              ))}
            </ul>
          </section>
        )}
      </RowList>

      {batch.length > 0 && (
        // Remounted after each batch, so no tick or choice carries over by accident. By the URL and not by the
        // report, whose cookie expires: deciding a sensitive one must not clear what is ticked.
        <form key={`${params.lote ?? ""}|${here}`} id={FORM} action={decideCandidates} className="flex flex-col gap-3">
          <input type="hidden" name="return_to" value={here} />
          <ul aria-label="Candidatos para decidir en bloque" className="flex flex-col border-t">
            {batch.map((c) => {
              const match = matches.get(c.id) ?? null;
              const suggested = preselectedSlug(match, offered);
              return (
                <li key={c.id} className="flex gap-1.5 border-b py-2 has-[input:checked]:bg-muted">
                  {/* The label widens the touch target of the box to 40px. */}
                  <label className="flex shrink-0 cursor-pointer self-start p-1">
                    <input
                      type="checkbox"
                      name="id"
                      value={c.id}
                      data-name={c.full_name}
                      data-lure={c.held_reason === "lure" ? "true" : undefined}
                      defaultChecked={keep?.selected.includes(c.id)}
                      aria-label={`Seleccionar ${c.full_name}`}
                      className={CHECKBOX}
                    />
                  </label>
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:flex-row lg:justify-between lg:gap-4">
                    <About c={c} held={held} minStars={minStars} />
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 lg:w-56 lg:shrink-0 lg:flex-col lg:items-start">
                      {/* The visible text of the field is the category itself, or "Elige categoría…". */}
                      <Label htmlFor={`cat-${c.id}`} className="sr-only">
                        Categoría
                      </Label>
                      <NativeSelect
                        id={`cat-${c.id}`}
                        aria-label={`Categoría de ${c.full_name}`}
                        aria-describedby={`cat-hint-${c.id}`}
                        name={categoryField(c.id)}
                        defaultValue={keep?.categories[c.id] ?? suggested}
                        className="max-lg:w-40"
                        size="sm"
                      >
                        <NativeSelectOption value="">Elige categoría…</NativeSelectOption>
                        {categoryOptions.map((o) => (
                          <NativeSelectOption key={o.slug} value={o.slug}>
                            {o.label}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                      <p id={`cat-hint-${c.id}`} className="min-w-0 text-xs wrap-anywhere text-muted-foreground">
                        {suggested ? suggestionText(match) : "Sin sugerencia"}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <BatchBar formId={FORM} rowCount={batch.length}>
            <IgnoreReason id={FORM} chosen={keep?.reason} other={keep?.other} />
          </BatchBar>
        </form>
      )}

      <Pager page={list.page} size={list.size} total={total} href={list.listLink} />
    </div>
  );
}
