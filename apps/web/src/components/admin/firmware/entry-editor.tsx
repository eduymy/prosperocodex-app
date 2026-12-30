import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EditorResult, SaveEntry } from "@/components/admin/firmware/entry-dialog-form";
import { EntryForm } from "@/components/admin/firmware/entry-form";
import type { Entry } from "@/components/admin/firmware/types";
import { todayMadrid, type FirmwareRange } from "@/lib/admin/firmware";
import { ENTRY_GONE, type SignalRef } from "@/lib/admin/firmware-queue";
import { fetchAll } from "@/lib/admin/review";
import { getCategories } from "@/lib/get-categories";

/**
 * SPEC029 / D6, SPEC031 / RF1 — `EntryForm` for its dialog: the same data as `/admin/firmware`, read for one
 * entry only (none for a new one). `params` are the ones the page would take from its URL.
 */
export async function entryEditor(supabase: SupabaseClient, params: Record<string, string>, save: SaveEntry): Promise<EditorResult> {
  const id = params.editar;
  const [entryRes, reposRes, signals, cats] = await Promise.all([
    id === undefined
      ? { data: null, error: null }
      : supabase
          .from("firmware_compat")
          .select("id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at, notes")
          .eq("id", id)
          .maybeSingle(),
    supabase.from("github_repos").select("full_name").eq("tracked", true).order("full_name"),
    id === undefined
      ? ([] as (SignalRef & FirmwareRange)[])
      : fetchAll<SignalRef & FirmwareRange>((from, to) =>
          supabase
            .from("firmware_signals")
            .select("entry_id, source_url, published_at, firmware_min, firmware_max")
            .eq("entry_id", id)
            .order("published_at", { ascending: false })
            .order("source_url")
            .range(from, to),
        ).catch(() => null),
    getCategories(),
  ]);
  if (entryRes.error || reposRes.error || !signals || !cats.ok) return { form: null, error: "No se han podido cargar los datos de la entrada. Inténtalo de nuevo." };
  const entry = entryRes.data as Entry | null;
  if (id !== undefined && !entry) return { form: null, error: ENTRY_GONE };
  const repos = ((reposRes.data ?? []) as { full_name: string }[]).map((r) => r.full_name);
  return {
    form: <EntryForm params={params} entries={entry ? [entry] : []} signals={signals} repos={repos} categories={cats.categories} today={todayMadrid()} dialog={{ save }} />,
    error: null,
  };
}
