import Link from "next/link";
import { confirmStaleEntry } from "@/app/admin/actions/firmware";
import { EntryEdit } from "@/components/admin/firmware/entry-edit";
import type { Entry } from "@/components/admin/firmware/types";
import { DECISION, defineQueue } from "@/components/admin/review/queue";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatRange, isStale, todayMadrid } from "@/lib/admin/firmware";
import { entryFingerprint, fromQueue, pendingSignalsText } from "@/lib/admin/firmware-queue";
import { formatDate } from "@/lib/admin/format";
import { fetchAll, reviewHref, signalKey } from "@/lib/admin/review";
import { categoryLabel, categoryMap, type RepoCategory } from "@/lib/categories";
import { cn } from "@/lib/utils";

type StaleEntry = Entry & { kindLabel: string; signals: { entry_id: string; source_url: string }[] };

/** SPEC011 — Matrix entries whose verification is older than `stale_after_days`, oldest first. */
export const staleQueue = defineQueue<StaleEntry>({
  slug: "desfasadas",
  title: "Entradas desfasadas",
  items: async (supabase) => {
    const { data, error } = await supabase.from("firmware_info").select("stale_after_days").maybeSingle();
    if (error) throw new Error(error.message);
    const staleDays = (data as { stale_after_days: number } | null)?.stale_after_days ?? 30;
    const entries = await fetchAll<Entry>((from, to) =>
      supabase
        .from("firmware_compat")
        .select("id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at, notes")
        .order("verified_at")
        .order("name")
        .order("id")
        .range(from, to),
    );
    const categories = await fetchAll<RepoCategory>((from, to) => supabase.from("repo_categories").select("slug, label").order("slug").range(from, to));
    const byKind = categoryMap(categories);
    const today = todayMadrid();
    // Newest first: the link of the card goes to the one that has to be reviewed first.
    const signals = await fetchAll<StaleEntry["signals"][number]>((from, to) =>
      supabase
        .from("firmware_signals")
        .select("entry_id, source_url")
        .order("published_at", { ascending: false })
        .order("entry_id")
        .order("source_url")
        .range(from, to),
    );
    return entries
      .filter((e) => isStale(e.verified_at, today, staleDays))
      .map((e) => ({ ...e, kindLabel: categoryLabel(byKind, e.kind), signals: signals.filter((s) => s.entry_id === e.id) }));
  },
  keyOf: (e) => e.id,
  titleOf: (e) => e.name,
  Item: ({ item: e, ctx }) => (
    <div className="flex flex-col gap-2 text-sm break-words">
      <p className="flex flex-wrap items-center gap-2">
        <StatusBadge kind="matrix" status={e.state} />
        <span>{e.kindLabel}</span>
        <strong>{formatRange(e.firmware_min, e.firmware_max)}</strong>
      </p>
      <p>
        Verificada el {formatDate(e.verified_at)}: conviene comprobar que sigue igual.
      </p>
      <p>
        <a href={e.source_url} rel="noopener noreferrer" className="underline underline-offset-4">
          Abrir la fuente<span className="sr-only"> de {e.name}</span>
        </a>
      </p>
      {e.notes && <p className="text-muted-foreground">{e.notes}</p>}
      {e.signals.length > 0 && (
        <p className="rounded-lg border border-warning-foreground p-3">
          {pendingSignalsText(e.signals.length)}: reverificar ahora las ocultaría.{" "}
          <Link href={reviewHref("senales", { pos: 0, item: signalKey(e.id, e.signals[0].source_url) })} className="underline underline-offset-4">
            Revisa antes la señal<span className="sr-only"> de {e.name}</span>
          </Link>
          .
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {e.signals.length === 0 && (
          <form action={confirmStaleEntry} className="w-full sm:w-auto">
            <input type="hidden" name="queue" value={ctx.queue} />
            <input type="hidden" name="return_to" value={ctx.returnTo} />
            <input type="hidden" name="item" value={e.id} />
            <input type="hidden" name="fingerprint" value={entryFingerprint(e)} />
            <SubmitButton size="lg" className={DECISION} pendingText="Reverificando…">
              Sigue igual<span className="sr-only">: {e.name}</span>
            </SubmitButton>
          </form>
        )}
        <EntryEdit
          id={e.id}
          name={e.name}
          href={fromQueue(`/admin/firmware?editar=${encodeURIComponent(e.id)}#editar`, ctx.queue, ctx.returnTo)}
          className={cn(buttonVariants({ size: "lg", variant: "outline" }), DECISION)}
        >
          Editar<span className="sr-only"> {e.name}</span>
        </EntryEdit>
      </div>
    </div>
  ),
});
