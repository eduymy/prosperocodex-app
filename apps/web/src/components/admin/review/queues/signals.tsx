import Link from "next/link";
import { applyFirmwareSignal, dismissFirmwareSignal, undoSignalDismissal } from "@/app/admin/actions/firmware";
import { EntryEdit } from "@/components/admin/firmware/entry-edit";
import { DECISION, defineQueue } from "@/components/admin/review/queue";
import { DismissForm } from "@/components/admin/review/queues/dismiss-form";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { applyHref, formatRange, signalProposal, todayMadrid } from "@/lib/admin/firmware";
import { fromQueue, newerSignal, signalEntryFields, signalFingerprint, type MatrixRow } from "@/lib/admin/firmware-queue";
import { formatDate, formatDateTime } from "@/lib/admin/format";
import { fetchAll, reviewHref, signalKey } from "@/lib/admin/review";
import { parse } from "@/lib/firmware";
import { STATE_LABELS, type Signal } from "@/lib/radar";
import { cn } from "@/lib/utils";

export type PendingSignal = Signal & { entry: MatrixRow | null; newer: Signal | null };

/** SPEC011 / RF5 — Releases newer than the verification that declare another range, newest first. */
export const signalQueue = defineQueue<PendingSignal>({
  slug: "senales",
  title: "Señales de firmware",
  undo: { "signal-dismissal": undoSignalDismissal },
  items: async (supabase) => {
    const [signals, entries] = await Promise.all([
      fetchAll<Signal>((from, to) =>
        supabase
          .from("firmware_signals")
          .select("entry_id, repo, title, source_url, published_at, firmware_min, firmware_max")
          .order("published_at", { ascending: false })
          .order("entry_id")
          .order("source_url")
          .range(from, to),
      ),
      fetchAll<MatrixRow>((from, to) =>
        supabase
          .from("firmware_compat")
          .select("id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at, notes")
          .order("id")
          .range(from, to),
      ),
    ]);
    const byId = new Map(entries.map((e) => [e.id, e]));
    return signals.map((s) => ({ ...s, entry: byId.get(s.entry_id) ?? null, newer: newerSignal(s, signals) }));
  },
  keyOf: (s) => signalKey(s.entry_id, s.source_url),
  titleOf: (s) => `${s.entry?.name ?? s.entry_id} — ${s.title ?? "release sin título"}`,
  Item: ({ item: s, ctx }) => {
    const entry = s.entry;
    const name = entry?.name ?? s.entry_id;
    // SPEC028 / D10: an old "patched" entry needs a state first, so it can only be edited.
    // SPEC032 / D4: with a gap between both ranges it can only be edited or dismissed.
    const gap = entry !== null && signalProposal(entry, s).gap;
    const canApply = entry !== null && !s.newer && entry.state !== "patched" && !gap;
    const next = entry ? signalEntryFields(entry, s, todayMadrid()) : null;
    const newRange = next && formatRange(next.firmware_min ? parse(next.firmware_min) : null, next.firmware_max ? parse(next.firmware_max) : null);
    return (
      <div className="flex flex-col gap-3 text-sm break-words">
        <p>
          <Badge variant="outline">Sin verificar</Badge>
        </p>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">La matriz dice</dt>
            <dd>
              <strong>{entry ? formatRange(entry.firmware_min, entry.firmware_max) : "—"}</strong>
              {entry && (
                <>
                  {" · "}
                  <a href={entry.source_url} rel="noopener noreferrer" className="underline underline-offset-4">
                    Fuente<span className="sr-only"> verificada de {entry.name}</span>
                  </a>
                  {" · "}verificada {formatDate(entry.verified_at)}
                </>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">La release declara</dt>
            <dd>
              <strong>{formatRange(s.firmware_min, s.firmware_max)}</strong>
              {" · "}
              <a href={s.source_url} rel="noopener noreferrer" className="underline underline-offset-4">
                Release<span className="sr-only"> de {name}</span>
              </a>
              {" · "}publicada {formatDateTime(s.published_at)}
            </dd>
          </div>
        </dl>
        {entry && next && canApply && (
          <p className="rounded-lg border p-3">
            Al aplicar, <strong>{name}</strong> queda en <strong>{newRange}</strong> · {STATE_LABELS[entry.state]}, con la release como fuente y
            verificada hoy, {formatDate(next.verified_at)}. El resto no cambia.
          </p>
        )}
        {gap && !s.newer && (
          <p className="rounded-lg border border-warning-foreground p-3">
            Entre los dos rangos puede haber versiones que ninguno declara, así que no se puede aplicar directamente. Usa «Editar antes» o descarta la señal.
          </p>
        )}
        {s.newer && (
          <p className="rounded-lg border border-warning-foreground p-3">
            Hay una señal más reciente de {name} pendiente. Aplicar esta la ocultaría:{" "}
            <Link href={reviewHref("senales", { pos: 0, item: signalKey(s.newer.entry_id, s.newer.source_url) })} className="underline underline-offset-4">
              revisa antes la más reciente<span className="sr-only"> de {name}</span>
            </Link>
            .
          </p>
        )}
        {entry && !s.newer && (
          <div className="flex flex-wrap items-center gap-2">
            {canApply && (
              <form action={applyFirmwareSignal} className="w-full sm:w-auto">
                <input type="hidden" name="queue" value={ctx.queue} />
                <input type="hidden" name="return_to" value={ctx.returnTo} />
                <input type="hidden" name="entry_id" value={s.entry_id} />
                <input type="hidden" name="source_url" value={s.source_url} />
                <input type="hidden" name="fingerprint" value={signalFingerprint(entry, s)} />
                <SubmitButton size="lg" className={DECISION} pendingText="Aplicando…">
                  Aplicar<span className="sr-only"> señal a {name}</span>
                </SubmitButton>
              </form>
            )}
            <EntryEdit
              id={s.entry_id}
              name={name}
              href={fromQueue(applyHref(s), ctx.queue, ctx.returnTo)}
              className={cn(buttonVariants({ size: "lg", variant: "outline" }), DECISION)}
            >
              Editar antes<span className="sr-only"> de aplicar la señal a {name}</span>
            </EntryEdit>
          </div>
        )}
        <DismissForm
          action={dismissFirmwareSignal}
          ctx={ctx}
          fields={{ entry_id: s.entry_id, source_url: s.source_url }}
          itemLabel={`la señal de ${name}`}
          placeholder="Falso positivo: corrige un cuelgue…"
        />
      </div>
    );
  },
});
