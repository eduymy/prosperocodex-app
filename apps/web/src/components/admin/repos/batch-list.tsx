import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { decideCandidates, ignoreHeldCandidate } from "@/app/admin/actions/repos";
import { ApproveForm } from "@/components/admin/repos/approve-form";
import { BatchBar } from "@/components/admin/repos/batch-bar";
import { CandidateSearch, loadCandidates, OutOfRange, Pager, type Candidate, type ListParams } from "@/components/admin/repos/candidate-data";
import { readBatchReport } from "@/components/admin/repos/batch-report";
import { TONE_CLASSES } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { BATCH_PAGE_SIZE, categoryField, heldReasonText, LURE_WARNING } from "@/lib/admin/candidate-batch";
import { IGNORE_REASONS, OTHER_REASON } from "@/lib/admin/candidate-review";
import { formatDate } from "@/lib/admin/format";
import { reviewHref } from "@/lib/admin/review";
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
        <a href={c.html_url ?? `https://github.com/${c.full_name}`} rel="noopener noreferrer" className="min-w-0 py-0.5 font-medium underline underline-offset-4">
          <span className="font-normal text-muted-foreground">{c.full_name.slice(0, slash)}</span>
          {c.full_name.slice(slash)}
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
      <p className="line-clamp-2 text-sm" title={c.description ?? undefined}>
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
 * The frequent reasons of the queue plus "Otro", whose text shows with CSS (works without JS). In the bar
 * (no `name`) the labels sit beside their field and are only read out on a phone.
 */
function IgnoreReason({ id, chosen, other, name }: { id: string; chosen?: string; other?: string; name?: string }) {
  const suffix = name ? <span className="sr-only"> de {name}</span> : null;
  const field = name ? "flex w-full max-w-xs flex-col gap-1" : "flex w-full items-center gap-2 sm:w-auto";
  const label = name ? "text-xs" : "text-xs max-sm:sr-only";
  return (
    <div className={`group/reason flex min-w-0 flex-1 flex-wrap items-end gap-2 ${name ? "basis-48" : "basis-32"}`}>
      <div className={field}>
        <Label htmlFor={`${id}-reason`} className={label}>
          Motivo para ignorar{suffix}
        </Label>
        <NativeSelect id={`${id}-reason`} name="reason_choice" defaultValue={chosen ?? ""} size="sm" className={name ? "w-full" : "w-full sm:w-64"}>
          <NativeSelectOption value="">{name ? "Elige un motivo…" : "Motivo para ignorar…"}</NativeSelectOption>
          {IGNORE_REASONS.map((reason) => (
            <NativeSelectOption key={reason} value={reason}>
              {reason}
            </NativeSelectOption>
          ))}
          <NativeSelectOption value={OTHER_REASON} data-other>
            Otro
          </NativeSelectOption>
        </NativeSelect>
      </div>
      <div className={`hidden group-has-[[data-other]:checked]/reason:flex ${name ? "w-full max-w-xs flex-col gap-1" : "w-full items-center gap-2 sm:w-64"}`}>
        <Label htmlFor={`${id}-other`} className={`${label} shrink-0`}>
          Otro motivo{suffix}
        </Label>
        <Input id={`${id}-other`} name="reason_other" defaultValue={other} maxLength={300} placeholder={name ? undefined : "Escribe el motivo"} className="h-7" />
      </div>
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

  return (
    <div className="flex flex-col gap-4">
      <CandidateSearch state={state} q={list.q} />
      <OutOfRange list={list} />
      <p className="text-sm text-muted-foreground">
        {total === 1 ? "1 candidato" : `${total} candidatos`}
        {held
          ? `. No cuentan como pendientes: entran solos en la cola ${minStars === null ? "al llegar al mínimo de estrellas" : `al llegar a ${minStars} estrellas`}, salvo los posibles cebos.`
          : ". Marca varios para aprobarlos o ignorarlos a la vez; revisa la categoría de cada uno."}
      </p>

      {rows.length === 0 && <p className="text-sm text-muted-foreground">No hay candidatos en esta vista.</p>}

      {sensitive.length > 0 && (
        <section aria-labelledby="sensibles" className="flex flex-col gap-2">
          <h3 id="sensibles" className="text-base font-semibold">
            Sensibles: se deciden de uno en uno
          </h3>
          <p className="text-sm text-muted-foreground">Antes de aprobarlos, comprueba que no enlazan juegos ni PKGs.</p>
          <ul className="flex flex-col border-t">
            {sensitive.map((c) => (
              <li key={c.id} className="flex flex-col gap-3 border-b py-3">
                <About c={c} held={held} minStars={minStars} />
                {held ? (
                  <div className="flex flex-col gap-3">
                    <ApproveForm c={c} here={here} match={matches.get(c.id) ?? null} categoryOptions={categoryOptions} />
                    <form action={ignoreHeldCandidate} className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="return_to" value={here} />
                      <IgnoreReason id={`held-${c.id}`} name={c.full_name} />
                      <SubmitButton size="sm" variant="outline" pendingText="Ignorando…" aria-label={`Ignorar ${c.full_name}`}>
                        Ignorar
                      </SubmitButton>
                    </form>
                  </div>
                ) : (
                  <div>
                    <Link
                      href={reviewHref("candidatos", { pos: 0, item: c.id })}
                      prefetch={false}
                      className="inline-flex min-h-6 items-center rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Decidir este<span className="sr-only">: {c.full_name}</span> →
                    </Link>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {batch.length > 0 && (
        // Remounted after each batch, so no tick or choice carries over by accident.
        <form key={`${report?.nonce ?? ""}|${here}`} id={FORM} action={decideCandidates} className="flex flex-col gap-3">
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
