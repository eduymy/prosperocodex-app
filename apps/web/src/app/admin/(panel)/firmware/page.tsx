import Link from "next/link";
import { DismissalsSection } from "@/components/admin/firmware/dismissals-section";
import { EntryForm } from "@/components/admin/firmware/entry-form";
import { MatrixSection } from "@/components/admin/firmware/matrix-section";
import type { Entry } from "@/components/admin/firmware/types";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { countQueues } from "@/components/admin/review/registry";
import { todayMadrid, type FirmwareRange } from "@/lib/admin/firmware";
import type { SignalRef } from "@/lib/admin/firmware-queue";
import { fetchAll, queuePath } from "@/lib/admin/review";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { getCategories } from "@/lib/get-categories";

const PENDING = [
  ["detectado", "detectados"],
  ["senales", "señales"],
  ["sin-rango", "repos sin rango"],
  ["desfasadas", "entradas desfasadas"],
] as const;

/** SPEC020 — One line with what is waiting in each firmware queue. */
async function PendingLine() {
  const counts = await countQueues(await getAdminSupabase(), PENDING.map(([slug]) => slug));
  return (
    <p className="text-sm">
      Pendiente de revisar:{" "}
      {PENDING.map(([slug, label], i) => (
        <span key={slug}>
          {i > 0 && " · "}
          <Link href={queuePath(slug)} className="rounded-sm py-1 underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {counts[slug] ?? "?"} {label}
          </Link>
        </span>
      ))}
    </p>
  );
}

async function Firmware({ searchParams }: { searchParams: PageProps<"/admin/firmware">["searchParams"] }) {
  const params = await searchParams;
  const supabase = await getAdminSupabase();
  const [infoRes, entriesRes, reposRes, signals, cats] = await Promise.all([
    supabase.from("firmware_info").select("stale_after_days").maybeSingle(),
    supabase
      .from("firmware_compat")
      .select("id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at, notes")
      .order("kind")
      .order("name"),
    supabase.from("github_repos").select("full_name").eq("tracked", true).order("full_name"),
    // Newest first: the links of the matrix and of the form go to the first signal of each entry.
    fetchAll<SignalRef & FirmwareRange>((from, to) =>
      supabase
        .from("firmware_signals")
        .select("entry_id, source_url, published_at, firmware_min, firmware_max")
        .order("published_at", { ascending: false })
        .order("entry_id")
        .order("source_url")
        .range(from, to),
    ).catch(() => null),
    getCategories(),
  ]);
  if (infoRes.error || entriesRes.error || reposRes.error || !signals || !cats.ok) {
    return <p role="alert">No se han podido cargar los datos de firmware.</p>;
  }
  const info = infoRes.data as { stale_after_days: number } | null;
  const entries = (entriesRes.data ?? []) as Entry[];
  const repos = ((reposRes.data ?? []) as { full_name: string }[]).map((r) => r.full_name);
  const today = todayMadrid();
  const staleDays = info?.stale_after_days ?? 30;

  // SPEC031 / D4: a link asks for the form (also without JS). Above the matrix, not after scrolling through it.
  const formAsked = ["editar", "nuevo", "cola"].some((name) => params[name] !== undefined);

  return (
    <div className="flex flex-col gap-8">
      <PendingLine />
      {formAsked && <EntryForm params={params} entries={entries} signals={signals} repos={repos} categories={cats.categories} today={today} />}
      <MatrixSection entries={entries} signals={signals} categories={cats.categories} today={today} staleDays={staleDays} />
      <DismissalsSection entries={entries} />
    </div>
  );
}

/**
 * SPEC011 / RF7 — Firmware matrix: entries, the entry form when a link asks for it and dismissals (SPEC020: the
 * queues live in /admin/revisar). No <Suspense>: what streams into one needs JavaScript to be shown, and the
 * form has to work without it (SPEC031 / D4). The panel already lets navigations block (`instant` in its layout).
 */
export default function FirmwarePage({ searchParams }: PageProps<"/admin/firmware">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Firmware</h1>
      <Flash searchParams={searchParams} />
      <AdminGate>{() => <Firmware searchParams={searchParams} />}</AdminGate>
    </>
  );
}
