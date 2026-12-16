import Link from "next/link";
import { Suspense } from "react";
import { approveCandidate, ignoreCandidates } from "../../actions";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { button, input, muted, secondary } from "@/components/admin/ui";
import { formatDateTime, pageOf } from "@/lib/admin/format";
import { getAdminSupabase } from "@/lib/admin/supabase";
import { CATEGORIES } from "@/lib/admin/validation";
import { CATEGORY_LABELS } from "@/lib/ranking";

const STATES = { pending: "Pendientes", approved: "Aprobados", ignored: "Ignorados" } as const;
type State = keyof typeof STATES;
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

type Candidate = {
  id: string;
  full_name: string;
  description: string | null;
  html_url: string | null;
  stars: number | null;
  pushed_at: string | null;
  topics: string[];
  matched_by: string[];
  sensitive: boolean;
  state: State;
  ignored_reason: string | null;
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function Candidates({ searchParams }: Props) {
  const params = await searchParams;
  const stateParam = first(params.estado);
  const state: State = stateParam && stateParam in STATES ? (stateParam as State) : "pending";
  const q = (first(params.q) ?? "").trim().slice(0, 100);
  const { page, from, to } = pageOf(params.pagina);

  const supabase = await getAdminSupabase();
  let query = supabase
    .from("github_candidates")
    .select("id, full_name, description, html_url, stars, pushed_at, topics, matched_by, sensitive, state, ignored_reason", { count: "exact" })
    .eq("state", state)
    .order("sensitive", { ascending: false })
    .order("stars", { ascending: false, nullsFirst: false })
    .order("full_name")
    .range(from, to);
  if (q) query = query.ilike("full_name", `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
  const { data, count, error } = await query;
  if (error) return <p role="alert">No se han podido cargar los candidatos.</p>;
  const rows = (data ?? []) as Candidate[];
  const total = count ?? 0;
  const here = `/admin/candidatos?estado=${state}${q ? `&q=${encodeURIComponent(q)}` : ""}&pagina=${page}`;
  const pageLink = (p: number) => `/admin/candidatos?estado=${state}${q ? `&q=${encodeURIComponent(q)}` : ""}&pagina=${p}`;

  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Filtrar por estado">
        <ul className="flex flex-wrap gap-2">
          {(Object.keys(STATES) as State[]).map((s) => (
            <li key={s}>
              <Link
                href={`/admin/candidatos?estado=${s}`}
                aria-current={s === state ? "page" : undefined}
                className={s === state ? `${button} inline-block` : `${secondary} inline-block`}
              >
                {STATES[s]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <form className="flex flex-wrap items-end gap-2" action="/admin/candidatos">
        <input type="hidden" name="estado" value={state} />
        <label className="flex flex-col gap-1 text-sm font-medium">
          Buscar por nombre
          <input className={input} name="q" defaultValue={q} />
        </label>
        <button className={secondary}>Buscar</button>
      </form>
      <p className={muted}>
        {total} candidato(s). Los sensibles van primero: antes de aprobarlos, comprueba que no enlazan juegos ni PKGs.
      </p>

      {rows.length === 0 ? (
        <p className={muted}>No hay candidatos en esta vista.</p>
      ) : (
        <>
        {/* One approve form per candidate; its controls live in the list through the form attribute. */}
        {state !== "approved" &&
          rows.map((c) => (
            <form key={c.id} id={`approve-${c.id}`} action={approveCandidate} hidden>
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="return_to" value={here} />
            </form>
          ))}
        <form action={ignoreCandidates} className="flex flex-col gap-3">
          <input type="hidden" name="return_to" value={here} />
          <ul className="flex flex-col">
            {rows.map((c) => (
              <li key={c.id} className="flex flex-col gap-2 border-b border-neutral-200 py-3 dark:border-neutral-800">
                <div className="flex flex-wrap items-baseline gap-2">
                  {state !== "approved" && (
                    <input type="checkbox" name="id" value={c.id} aria-label={`Seleccionar ${c.full_name}`} />
                  )}
                  <a href={c.html_url ?? `https://github.com/${c.full_name}`} rel="noopener noreferrer" className="font-medium underline-offset-4 hover:underline">
                    {c.full_name}
                  </a>
                  {c.sensitive && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                      ⚠ Sensible
                    </span>
                  )}
                  <span className="text-xs text-neutral-600 dark:text-neutral-400">
                    ★ {c.stars ?? "—"} · último push {formatDateTime(c.pushed_at)}
                  </span>
                </div>
                {c.description && <p className="text-sm">{c.description}</p>}
                <p className="text-xs text-neutral-600 dark:text-neutral-400">
                  Encontrado por: {c.matched_by.join(", ") || "—"}
                  {c.topics.length > 0 && ` · topics: ${c.topics.join(", ")}`}
                </p>
                {c.ignored_reason && <p className="text-xs">Motivo: {c.ignored_reason}</p>}
                {state !== "approved" && (
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="flex flex-col gap-1 text-xs font-medium">
                      Categoría
                      <select className={input} name="category" form={`approve-${c.id}`} defaultValue="" required>
                        <option value="" disabled>
                          Elige…
                        </option>
                        {CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {CATEGORY_LABELS[cat]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button className={button} form={`approve-${c.id}`}>
                      Aprobar
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {state !== "ignored" && (
            <fieldset className="flex flex-wrap items-end gap-2 rounded border border-neutral-200 p-3 dark:border-neutral-800">
              <legend className="px-1 text-sm font-medium">Ignorar los seleccionados</legend>
              <label className="flex flex-col gap-1 text-sm">
                Motivo
                <input className={input} name="reason" maxLength={300} placeholder="Fuera de alcance, enlaza PKGs…" />
              </label>
              <button className={secondary}>
                Ignorar seleccionados
              </button>
            </fieldset>
          )}
        </form>
        </>
      )}

      {total > 50 && (
        <nav aria-label="Páginas" className="flex items-center gap-3 text-sm">
          {page > 1 && <Link href={pageLink(page - 1)} className="underline">← Anterior</Link>}
          <span>
            Página {page} de {Math.ceil(total / 50)}
          </span>
          {page * 50 < total && <Link href={pageLink(page + 1)} className="underline">Siguiente →</Link>}
        </nav>
      )}
    </div>
  );
}

/** SPEC006 / RF13 — GitHub review queue: approve with a category or ignore with a reason. */
export default function CandidatesPage({ searchParams }: PageProps<"/admin/candidatos">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Candidatos de GitHub</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-neutral-500">Cargando…</p>}>
        <AdminGate>{() => <Candidates searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </>
  );
}
