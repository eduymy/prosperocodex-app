import Link from "next/link";
import { Suspense } from "react";
import { DismissalsSection } from "@/components/admin/firmware/dismissals-section";
import { EntryForm } from "@/components/admin/firmware/entry-form";
import { MatrixSection } from "@/components/admin/firmware/matrix-section";
import type { Entry } from "@/components/admin/firmware/types";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { countQueues } from "@/components/admin/review/registry";
import { todayMadrid } from "@/lib/admin/firmware";
import { queuePath } from "@/lib/admin/review";
import { getAdminSupabase } from "@/lib/admin/supabase";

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
          <Link href={queuePath(slug)} className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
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
  const [infoRes, entriesRes, reposRes] = await Promise.all([
    supabase.from("firmware_info").select("stale_after_days").maybeSingle(),
    supabase
      .from("firmware_compat")
      .select("id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at, notes")
      .order("kind")
      .order("name"),
    supabase.from("github_repos").select("full_name").eq("tracked", true).order("full_name"),
  ]);
  if (infoRes.error || entriesRes.error || reposRes.error) {
    return <p role="alert">No se han podido cargar los datos de firmware.</p>;
  }
  const info = infoRes.data as { stale_after_days: number } | null;
  const entries = (entriesRes.data ?? []) as Entry[];
  const repos = ((reposRes.data ?? []) as { full_name: string }[]).map((r) => r.full_name);
  const today = todayMadrid();
  const staleDays = info?.stale_after_days ?? 30;

  return (
    <div className="flex flex-col gap-8">
      <PendingLine />
      <MatrixSection entries={entries} today={today} staleDays={staleDays} />
      <EntryForm params={params} entries={entries} repos={repos} today={today} />
      <DismissalsSection entries={entries} />
    </div>
  );
}

/** SPEC011 / RF7 — Firmware matrix: entries, the entry form and dismissals (SPEC020: the queues live in /admin/revisar). */
export default function FirmwarePage({ searchParams }: PageProps<"/admin/firmware">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Firmware</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Firmware searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </>
  );
}
