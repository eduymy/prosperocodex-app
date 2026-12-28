import Link from "next/link";
import { Suspense } from "react";
import { AdminGate } from "@/components/admin/gate";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { auditDiff, formatDateTime, pageOf } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";

const TABLES = [
  "github_repos",
  "github_candidates",
  "repo_categories",
  "firmware_compat",
  "firmware_info",
  "firmware_signal_dismissals",
  "firmware_detected_dismissals",
  "github_discovery_settings",
  "github_topic_groups",
  "github_text_queries",
  "youtube_channel_requests",
  "youtube_channels",
  "catalog_sources",
  "alert_settings",
  "alert_types",
  "alerts",
  "score_settings",
  "search_settings",
];
const ACTIONS: Record<string, string> = { insert: "Alta", update: "Cambio", delete: "Baja" };

type Entry = {
  id: number;
  at: string;
  user_id: string | null;
  table_name: string;
  row_key: string | null;
  action: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
};
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function History({ searchParams }: Props) {
  const params = await searchParams;
  const table = typeof params.tabla === "string" && TABLES.includes(params.tabla) ? params.tabla : null;
  const { page, from, to } = pageOf(params.pagina);
  const supabase = await getAdminSupabase();
  let query = supabase
    .from("admin_audit")
    .select("id, at, user_id, table_name, row_key, action, before, after", { count: "exact" })
    .order("at", { ascending: false })
    .range(from, to);
  if (table) query = query.eq("table_name", table);
  const [{ data, count, error }, me] = await Promise.all([query, supabase.auth.getUser()]);
  if (error) return <p role="alert">No se ha podido cargar el historial.</p>;
  const entries = (data ?? []) as Entry[];
  const total = count ?? 0;
  const myId = me.data.user?.id;
  const link = (p: number) => `/admin/historial?${table ? `tabla=${table}&` : ""}pagina=${p}`;

  return (
    <div className="flex flex-col gap-4">
      <form action="/admin/historial" className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tabla">Tabla</Label>
          <NativeSelect id="tabla" name="tabla" defaultValue={table ?? ""}>
            <NativeSelectOption value="">Todas</NativeSelectOption>
            {TABLES.map((t) => (
              <NativeSelectOption key={t} value={t}>
                {t}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {/* GET form: no server action, so a plain button (SubmitButton is for actions). */}
        <Button type="submit" variant="outline">
          Filtrar
        </Button>
      </form>
      <p className="text-sm text-muted-foreground">{total} cambio(s) hechos desde el panel. Los de los workers no se registran.</p>
      <ol className="flex flex-col">
        {entries.map((e) => (
          <li key={e.id} className="flex flex-col gap-1 border-b py-3">
            <p className="text-sm">
              <time dateTime={e.at}>{formatDateTime(e.at)}</time> · {ACTIONS[e.action] ?? e.action} en{" "}
              <span className="font-mono">{e.table_name}</span>
              {e.row_key && (
                <>
                  {" "}
                  · <span className="font-medium">{e.row_key}</span>
                </>
              )}{" "}
              · {e.user_id === myId ? "tú" : (e.user_id ?? "—")}
            </p>
            <table className="w-full table-fixed text-left text-xs">
              <caption className="sr-only">
                Cambios en {e.table_name} {e.row_key}
              </caption>
              <thead className="sr-only">
                <tr>
                  <th>Campo</th>
                  <th>Antes</th>
                  <th>Después</th>
                </tr>
              </thead>
              <tbody>
                {auditDiff(e.before, e.after).map((d) => (
                  <tr key={d.field}>
                    <td className="w-1/3 py-0.5 pr-3 font-mono [overflow-wrap:anywhere] sm:w-1/4">{d.field}</td>
                    <td className="py-0.5 pr-3 [overflow-wrap:anywhere] text-destructive line-through">{d.before}</td>
                    <td className="py-0.5 font-medium [overflow-wrap:anywhere]">{d.after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </li>
        ))}
      </ol>
      {total > 50 && (
        <nav aria-label="Páginas" className="flex items-center gap-3 text-sm">
          {page > 1 && <Link href={link(page - 1)} className="underline underline-offset-4">← Anterior</Link>}
          <span>
            Página {page} de {Math.ceil(total / 50)}
          </span>
          {page * 50 < total && <Link href={link(page + 1)} className="underline underline-offset-4">Siguiente →</Link>}
        </nav>
      )}
    </div>
  );
}

/** SPEC006 / RF18 — Every change made from the panel, with before and after. */
export default function HistoryPage({ searchParams }: PageProps<"/admin/historial">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Historial de cambios</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <History searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </>
  );
}
