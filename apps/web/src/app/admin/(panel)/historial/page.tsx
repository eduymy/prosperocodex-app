import Link from "next/link";
import { Suspense } from "react";
import { AdminGate } from "@/components/admin/gate";
import { input, muted, secondary } from "@/components/admin/ui";
import { auditDiff, formatDateTime, pageOf } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";

const TABLES = [
  "github_repos",
  "github_candidates",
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
        <label className="flex flex-col gap-1 text-sm font-medium">
          Tabla
          <select className={input} name="tabla" defaultValue={table ?? ""}>
            <option value="">Todas</option>
            {TABLES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <button className={secondary}>Filtrar</button>
      </form>
      <p className={muted}>{total} cambio(s) hechos desde el panel. Los de los workers no se registran.</p>
      <ol className="flex flex-col">
        {entries.map((e) => (
          <li key={e.id} className="flex flex-col gap-1 border-b border-neutral-200 py-3 dark:border-neutral-800">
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
            <table className="text-left text-xs">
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
                    <td className="py-0.5 pr-3 font-mono">{d.field}</td>
                    <td className="max-w-xs py-0.5 pr-3 break-words text-red-800 line-through dark:text-red-300">{d.before}</td>
                    <td className="max-w-xs py-0.5 break-words text-emerald-800 dark:text-emerald-300">{d.after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </li>
        ))}
      </ol>
      {total > 50 && (
        <nav aria-label="Páginas" className="flex items-center gap-3 text-sm">
          {page > 1 && <Link href={link(page - 1)} className="underline">← Anterior</Link>}
          <span>
            Página {page} de {Math.ceil(total / 50)}
          </span>
          {page * 50 < total && <Link href={link(page + 1)} className="underline">Siguiente →</Link>}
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
      <Suspense fallback={<p className="text-sm text-neutral-500">Cargando…</p>}>
        <AdminGate>{() => <History searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </>
  );
}
