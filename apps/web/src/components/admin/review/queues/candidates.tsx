import { TriangleAlert } from "lucide-react";
import { approveReviewCandidate, ignoreReviewCandidate, reopenReviewCandidate } from "@/app/admin/actions/repos";
import { FieldError, invalidProps } from "@/components/admin/review/field-error";
import { DECISION, defineQueue, type ReviewContext } from "@/components/admin/review/queue";
import { TONE_CLASSES } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatDateTime } from "@/lib/admin/format";
import { IGNORE_REASONS, OTHER_REASON } from "@/lib/admin/candidate-review";
import { fetchAll } from "@/lib/admin/review";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { activeCategories } from "@/lib/categories";
import { parseCategoryMatch, preselectedSlug, suggestionText } from "@/lib/category-suggestion";
import { getCategories } from "@/lib/get-categories";

export type PendingCandidate = {
  id: string;
  full_name: string;
  description: string | null;
  stars: number | null;
  pushed_at: string | null;
  topics: string[];
  matched_by: string[];
  sensitive: boolean;
};

/** A native radio that looks like a button; the dot keeps the state visible without relying on color. */
const CHOICE =
  "flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-input px-3 py-1.5 text-sm has-[:checked]:border-foreground has-[:checked]:bg-muted has-[:checked]:font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring";
const RADIO = "size-4 shrink-0 accent-primary outline-none";

/** One click when there is a suggestion: it comes ticked. The suggestion is only asked for the item shown. */
async function ApproveChoices({ c, ctx }: { c: PendingCandidate; ctx: ReviewContext }) {
  const cats = await getCategories();
  if (!cats.ok) return <p role="alert">No se han podido cargar las categorías: recarga la página para aprobar.</p>;
  const options = activeCategories(cats.categories);
  const supabase = await getAdminSupabase();
  // A failed suggestion is the same as none: the admin chooses.
  const { data } = await supabase.rpc("category_match", { full_name: c.full_name, description: c.description ?? "", topics: c.topics });
  const match = parseCategoryMatch(data);
  const suggested = preselectedSlug(
    match,
    options.map((o) => o.slug),
  );
  return (
    <form action={approveReviewCandidate} className="flex flex-col items-start gap-3 border-t pt-4">
      <input type="hidden" name="id" value={c.id} />
      <input type="hidden" name="return_to" value={ctx.returnTo} />
      <fieldset className="flex flex-col gap-2" aria-describedby="category-hint">
        <legend className="mb-2 text-base font-semibold">Aprobar en la categoría</legend>
        <p id="category-hint" className="text-sm text-muted-foreground">
          {suggested ? `${suggestionText(match)}.` : "Sin sugerencia: elige una."}
        </p>
        <div className="flex flex-wrap gap-2">
          {options.map((o) => (
            <label key={o.slug} className={CHOICE}>
              <input type="radio" name="category" value={o.slug} defaultChecked={o.slug === suggested} required className={RADIO} />
              {o.label}
              {o.slug === suggested && <span className="text-xs text-muted-foreground">(sugerida)</span>}
            </label>
          ))}
        </div>
      </fieldset>
      <SubmitButton size="lg" className={DECISION} pendingText="Aprobando…">
        Aprobar<span className="sr-only"> {c.full_name}</span>
      </SubmitButton>
    </form>
  );
}

/** Two clicks: a frequent reason and "Ignorar". The text of "Otro" shows with CSS, so it works without JS. */
function IgnoreChoices({ c, ctx }: { c: PendingCandidate; ctx: ReviewContext }) {
  // What was chosen and typed, if the server rejected it.
  const chosen = ctx.draft?.values?.reason_choice?.[0];
  const other = ctx.draft?.values?.reason_other?.[0] ?? "";
  return (
    <form key={JSON.stringify([chosen, other])} action={ignoreReviewCandidate} className="group/ignore mt-2 flex flex-col items-start gap-3 border-t pt-4">
      <input type="hidden" name="id" value={c.id} />
      <input type="hidden" name="return_to" value={ctx.returnTo} />
      <fieldset>
        <legend className="mb-2 text-base font-semibold">O ignorar por</legend>
        <div className="flex flex-wrap gap-2">
          {IGNORE_REASONS.map((reason) => (
            <label key={reason} className={CHOICE}>
              <input type="radio" name="reason_choice" value={reason} defaultChecked={chosen === reason} required className={RADIO} />
              {reason}
            </label>
          ))}
          <label className={CHOICE}>
            <input type="radio" name="reason_choice" value={OTHER_REASON} defaultChecked={chosen === OTHER_REASON} data-other required className={RADIO} />
            Otro
          </label>
        </div>
      </fieldset>
      <div data-field className="hidden w-full max-w-md flex-col gap-1.5 group-has-[[data-other]:checked]/ignore:flex">
        <Label htmlFor="reason-other">Otro motivo</Label>
        <Input id="reason-other" name="reason_other" defaultValue={other} maxLength={300} {...invalidProps(ctx, "reason_other")} />
        <FieldError ctx={ctx} name="reason_other" />
      </div>
      <SubmitButton size="lg" variant="outline" className={DECISION} pendingText="Ignorando…">
        Ignorar<span className="sr-only"> {c.full_name}</span>
      </SubmitButton>
    </form>
  );
}

/** Pending candidates, the sensitive ones first (RF4). */
export const candidateQueue = defineQueue<PendingCandidate>({
  slug: "candidatos",
  title: "Candidatos",
  items: (supabase) =>
    fetchAll<PendingCandidate>((from, to) =>
      supabase
        .from("github_candidates")
        .select("id, full_name, description, stars, pushed_at, topics, matched_by, sensitive")
        .eq("state", "pending")
        .order("sensitive", { ascending: false })
        .order("stars", { ascending: false, nullsFirst: false })
        .order("full_name")
        .range(from, to),
    ),
  keyOf: (c) => c.id,
  titleOf: (c) => c.full_name,
  undo: { candidate: reopenReviewCandidate },
  Item: ({ item: c, ctx }) => (
    <div className="flex flex-col gap-2 break-words">
      {c.sensitive && (
        <p className="text-sm">
          <Badge className={`${TONE_CLASSES.warning} mr-2`}>
            <TriangleAlert aria-hidden />
            Sensible
          </Badge>
          Antes de aprobarlo, comprueba que no enlaza juegos ni PKGs.
        </p>
      )}
      {c.description && <p className="text-sm">{c.description}</p>}
      <p className="text-sm">
        <a href={`https://github.com/${c.full_name}`} rel="noopener noreferrer" className="underline underline-offset-4">
          Ver en GitHub<span className="sr-only">: {c.full_name}</span>
        </a>
        <span className="text-muted-foreground">
          {" "}
          · ★ {c.stars ?? "—"} · último push {formatDateTime(c.pushed_at)}
        </span>
      </p>
      <p className="text-sm text-muted-foreground">
        Encontrado por: {c.matched_by.join(", ") || "—"}
        {c.topics.length > 0 && ` · topics: ${c.topics.join(", ")}`}
      </p>
      <ApproveChoices c={c} ctx={ctx} />
      <IgnoreChoices c={c} ctx={ctx} />
    </div>
  ),
});
