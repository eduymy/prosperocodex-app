import { randomUUID } from "node:crypto";
import { keepFirmware } from "@/app/admin/actions/firmware-review";
import { EntryEdit } from "@/components/admin/firmware/entry-edit";
import { ReviewFocus } from "@/components/admin/review/review-focus";
import { ReviewNotice } from "@/components/admin/review/review-notice";
import { SavedRows } from "@/components/admin/saved-rows";
import { UnsupportedBar } from "@/components/admin/review/unsupported-bar";
import { UnsupportedKept } from "@/components/admin/review/unsupported-kept";
import { readKeepReport, UnsupportedReport } from "@/components/admin/review/unsupported-report";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { formatRange, isStale, todayMadrid } from "@/lib/admin/firmware";
import { fromQueue } from "@/lib/admin/firmware-queue";
import { groupByCategory, KEEP_LIMIT, maxField, REVIEW_COLUMNS, type ReviewRow } from "@/lib/admin/firmware-review";
import { formatDate } from "@/lib/admin/format";
import { unsupportedTitle } from "@/lib/admin/inbox";
import { fetchAll, parseReviewParams, queuePath, UNSUPPORTED_SLUG } from "@/lib/admin/review";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { format } from "@/lib/firmware";
import { cn } from "@/lib/utils";

const FORM = "firmware-review";
const HEADING_ID = "review-title";
const PATH = queuePath(UNSUPPORTED_SLUG);
const LINK = "rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring";

type Row = ReviewRow & { stale: boolean };

/**
 * Name, range and state, latest release, source and "Corregir". On a phone "Corregir" closes the last
 * line so it does not narrow the text; from `sm` it sits at the top right.
 */
/** What the "Corregir" of a row and the "Editar" of the gap it leaves share. */
const editOf = (row: Row) => ({
  id: row.id,
  name: row.name,
  queue: UNSUPPORTED_SLUG as typeof UNSUPPORTED_SLUG,
  returnTo: PATH,
  href: fromQueue(`/admin/firmware?editar=${encodeURIComponent(row.id)}#editar`, UNSUPPORTED_SLUG, PATH),
});

function EntryRow({ row, ticked }: { row: Row; ticked: boolean }) {
  // The date never breaks apart from itself: a long tag wraps before it.
  const release = row.latest_release_tag && (
    <>
      {row.latest_release_tag} <span className="whitespace-nowrap">· {formatDate(row.latest_release_at)}</span>
    </>
  );
  return (
    <div className="relative flex gap-1.5">
      {/* The label widens the touch target of the box to 40px. */}
      <label className="flex shrink-0 cursor-pointer self-start p-1">
        <input
          type="checkbox"
          name="item"
          value={row.id}
          defaultChecked={ticked}
          aria-label={`Seleccionar ${row.name}`}
          className="size-6 shrink-0 accent-action focus-visible:outline-2 focus-visible:outline-offset-2"
        />
      </label>
      <input type="hidden" name={maxField(row.id)} value={format(row.firmware_max)} />
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm wrap-anywhere sm:pr-24">
        <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3">
          <h3 className="font-medium">{row.name}</h3>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <strong className="whitespace-nowrap">{formatRange(row.firmware_min, row.firmware_max)}</strong>
            <StatusBadge kind="matrix" status={row.state} />
          </p>
        </div>
        <p>
          <span className="text-muted-foreground">Última release: </span>
          {!release ? (
            row.repo_full_name ? "sin releases registradas" : "sin repositorio"
          ) : row.latest_release_url ? (
            <a href={row.latest_release_url} rel="noopener noreferrer" className={LINK}>
              {release}
              <span className="sr-only"> de {row.name}</span>
            </a>
          ) : (
            release
          )}
        </p>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <a href={row.source_url} rel="noopener noreferrer" className={`${LINK} inline-flex min-h-6 items-center`}>
            Fuente<span className="sr-only"> de {row.name}</span>
          </a>
          <span className="text-muted-foreground">verificada el {formatDate(row.verified_at)}</span>
          {row.stale && <StatusBadge kind="validity" status="warning" label="Desfasada" />}
          <EntryEdit
            {...editOf(row)}
            // `cn`, as in `Button`: without it the transparent border of the base wins.
            className={cn(buttonVariants({ size: "sm", variant: "outline" }), "ml-auto sm:absolute sm:top-2 sm:right-0")}
          >
            Corregir<span className="sr-only"> {row.name}</span>
          </EntryEdit>
        </div>
      </div>
    </div>
  );
}

async function load() {
  const supabase = await getAdminSupabase();
  const [rows, info] = await Promise.all([
    fetchAll<ReviewRow>((from, to) =>
      supabase.from("firmware_review_queue").select(REVIEW_COLUMNS).order("kind_order").order("kind").order("name").order("id").range(from, to),
    ),
    supabase.from("firmware_info").select("latest_firmware, stale_after_days").maybeSingle(),
  ]);
  if (info.error) throw new Error(info.error.message);
  const firmware = info.data as { latest_firmware: number; stale_after_days: number } | null;
  const today = todayMadrid();
  const staleDays = firmware?.stale_after_days ?? 30;
  return {
    latest: firmware?.latest_firmware ?? null,
    rows: rows.map((r): Row => ({ ...r, stale: isStale(r.verified_at, today, staleDays) })),
  };
}

const heading = (latest: number | null) => (
  <h1 id={HEADING_ID} tabIndex={-1} className="rounded-sm text-2xl font-semibold break-words outline-none focus-visible:ring-2 focus-visible:ring-ring">
    {unsupportedTitle(latest)}
  </h1>
);

/** SPEC029 / RF1, RF2 — Matrix entries below the latest firmware, by category, to decide in bulk. */
export async function UnsupportedList({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  // `ok`, `error` and `corregir` come from "Corregir"; `lote`, from a batch.
  const params = parseReviewParams(raw);
  const report = await readKeepReport(raw.lote);
  let data: Awaited<ReturnType<typeof load>>;
  try {
    data = await load();
  } catch {
    return (
      <>
        {heading(null)}
        <p role="alert">No se ha podido cargar la lista. Inténtalo de nuevo más tarde.</p>
      </>
    );
  }
  const { rows, latest } = data;
  const version = latest === null ? "el último firmware" : format(latest);
  const kept = new Set(report?.keep?.selected);
  const corrected = params.fixEntry ? rows.find((r) => r.id === params.fixEntry) : undefined;
  // Saved, but still here: said inside the same notice, naming the entry.
  const stillListed =
    corrected && `«${corrected.name}» sigue en la lista porque su máximo no llega a ${version}. Si está bien así, márcala y pulsa «Sigue sin soporte».`;

  return (
    <div className="flex flex-col gap-3">
      {heading(latest)}
      {params.moveFocus && (
        <ReviewFocus headingId={HEADING_ID} token={JSON.stringify([params.ok, params.error])} move message={[params.ok, stillListed].filter(Boolean).join(" ")} />
      )}
      <ReviewNotice queue={{ slug: UNSUPPORTED_SLUG }} params={params} returnTo={PATH}>
        {stillListed && <p className="w-full">{stillListed}</p>}
      </ReviewNotice>
      {stillListed && !params.ok && <p className="text-sm">{stillListed}</p>}
      {report && <UnsupportedReport report={report} />}
      {rows.length === 0 ? (
        <p className="text-sm">
          No queda ninguna: las entradas de la matriz llegan a {version} o ya has dicho que siguen sin soporte.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {rows.length === 1 ? "1 herramienta" : `${rows.length} herramientas`} sin soporte declarado para {version}, que no es lo mismo que fallar.
          </p>
          <p className="text-sm">
            Si una sigue sin admitirlo, márcala y pulsa «Sigue sin soporte»: saldrá de esta lista hasta el siguiente firmware y la web no cambia. Si ya
            lo admite, pulsa «Corregir».
          </p>
        </>
      )}
      {/* Remounted after each batch (`?lote=`), so no tick carries over by accident. Also there with no rows:
          it says where the last one went. */}
      <form key={`${raw.lote ?? ""}|${latest}`} id={FORM} action={keepFirmware} className="flex flex-col gap-4 empty:hidden">
        {/* Enter on a checkbox submits with the first submit button of the form (the bar stops it once
            hydrated): this one has no `op`, so the server saves nothing. */}
        <button type="submit" tabIndex={-1} aria-hidden="true" className="hidden" />
        <input type="hidden" name="seen" value={latest === null ? "" : format(latest)} />
        <SavedRows
          groups={groupByCategory(rows).map((group) => ({
            key: group.kind,
            label: group.label,
            rows: group.rows.map((row) => ({
              id: row.id,
              node: <EntryRow row={row} ticked={kept.has(row.id)} />,
              again: (
                <EntryEdit {...editOf(row)} className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>
                  Editar
                </EntryEdit>
              ),
            })),
          }))}
          stamp={randomUUID()}
          stillReason={`su máximo no llega a ${version}. Si está bien así, márcala y pulsa «Sigue sin soporte».`}
          goneReason={`su máximo ya llega a ${version} o ya estaba marcada como «Sigue sin soporte» con ese máximo.`}
          headingId={HEADING_ID}
        />
        {rows.length > 0 && <UnsupportedBar formId={FORM} rowCount={rows.length} limit={KEEP_LIMIT} />}
      </form>
      {/* The report goes with the page: this is how a mistake is undone later. */}
      {latest !== null && <UnsupportedKept latest={latest} />}
    </div>
  );
}
