import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { TABLE_LABELS, auditSubject, historyHref, historyParams, tableLabel } from "@/lib/admin/activity";
import { auditDiff, formatDateTime, pageOf } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";

const ACTIONS: Record<string, string> = { insert: "Alta", update: "Cambio", delete: "Baja" };
const LINK = "rounded-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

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

/** SPEC006 / RF18 — Changes made from the panel, with its table filter and pagination. */
export async function AuditHistory({ searchParams }: Props) {
  const { table, page: asked } = historyParams(await searchParams);
  const supabase = await getAdminSupabase();
  const load = (page: number) => {
    const { from, to } = pageOf(String(page));
    const query = supabase
      .from("admin_audit")
      .select("id, at, user_id, table_name, row_key, action, before, after", { count: "exact" })
      .order("at", { ascending: false })
      .range(from, to);
    return table ? query.eq("table_name", table) : query;
  };
  const [first, me] = await Promise.all([load(asked), supabase.auth.getUser()]);
  // Past the last page PostgREST answers with an error (PGRST103) or with nothing.
  const outOfRange = asked > 1 && (first.error?.code === "PGRST103" || (!first.error && first.data?.length === 0));
  const { data, count, error } = outOfRange ? await load(1) : first;
  if (error) return <p role="alert">No se ha podido cargar el historial.</p>;
  const page = outOfRange ? 1 : asked;
  const entries = (data ?? []) as Entry[];
  const total = count ?? 0;
  const myId = me.data.user?.id;

  return (
    <div className="flex flex-col gap-4">
      {/* A GET form keeps the fragment of its action, so the page lands on the history again. */}
      <form action="/admin/actividad#historial" className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tabla">Qué se cambió</Label>
          <NativeSelect key={table ?? ""} id="tabla" name="tabla" defaultValue={table ?? ""}>
            <NativeSelectOption value="">Todo</NativeSelectOption>
            {Object.entries(TABLE_LABELS).map(([value, label]) => (
              <NativeSelectOption key={value} value={value}>
                {label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {/* GET form: no server action, so a plain button (SubmitButton is for actions). */}
        <Button type="submit" variant="outline" className="h-10 rounded-full px-4">
          Filtrar
        </Button>
      </form>
      {outOfRange && (
        <p role="status" className="text-sm">
          La página {asked} no existe: se muestra la primera.
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        {total} {total === 1 ? "cambio hecho" : "cambios hechos"} desde el panel. Lo que hacen las ingestas no se registra.
      </p>
      <ol className="flex flex-col">
        {entries.map((e) => {
          const subject = auditSubject(e);
          const title = `${ACTIONS[e.action] ?? e.action} en ${tableLabel(e.table_name)}`;
          const diff = auditDiff(e.before, e.after);
          return (
            <li key={e.id} className="flex min-w-0 flex-col gap-1 border-b py-3">
              <h3 className="text-sm font-medium [overflow-wrap:anywhere]">
                {title}
                {subject && `: ${subject}`}
              </h3>
              <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                <time dateTime={e.at}>{formatDateTime(e.at)}</time> ·{" "}
                {e.user_id && e.user_id === myId ? "por ti" : e.user_id ? `por otro administrador (${e.user_id.slice(0, 8)})` : "autor desconocido"}
              </p>
              <details>
                <summary className="min-h-6 w-fit cursor-pointer rounded-sm text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  Ver el detalle ({diff.length} {diff.length === 1 ? "campo" : "campos"})
                  <span className="sr-only">
                    : {title} {subject}
                  </span>
                </summary>
                <table className="mt-2 w-full table-fixed text-left text-xs">
                  <caption className="sr-only">
                    {title} {subject}
                  </caption>
                  <thead className="sr-only">
                    <tr>
                      <th>Campo</th>
                      <th>Antes</th>
                      <th>Después</th>
                    </tr>
                  </thead>
                  <tbody>
                    {diff.map((d) => (
                      <tr key={d.field} className="align-top">
                        <td className="w-1/3 py-0.5 pr-3 font-mono [overflow-wrap:anywhere] sm:w-1/4">{d.field}</td>
                        <td className="py-0.5 pr-3 [overflow-wrap:anywhere] text-destructive line-through">{d.before}</td>
                        <td className="py-0.5 font-medium [overflow-wrap:anywhere]">{d.after}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </li>
          );
        })}
      </ol>
      {total > 50 && (
        <nav aria-label="Páginas del historial" className="flex flex-wrap items-center gap-3 text-sm">
          {page > 1 && (
            <Link href={historyHref(table, page - 1)} className={LINK}>
              ← Anterior
            </Link>
          )}
          <span>
            Página {page} de {Math.ceil(total / 50)}
          </span>
          {page * 50 < total && (
            <Link href={historyHref(table, page + 1)} className={LINK}>
              Siguiente →
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
