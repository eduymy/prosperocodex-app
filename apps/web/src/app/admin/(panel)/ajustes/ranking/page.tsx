import { Suspense } from "react";
import { saveScoreSettings } from "@/app/admin/actions/settings";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { Advanced, FormError, TextField } from "@/components/admin/settings/fields";
import { readDraft } from "@/components/admin/settings/read-draft";
import { SettingsNav } from "@/components/admin/settings/settings-nav";
import { Card, CardContent } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { formKey, formState } from "@/lib/admin/form-draft";
import { getAdminSupabase } from "@/lib/admin/supabase";

type Field = readonly [name: ScoreName, label: string, step: string, help: string];
type ScoreName = "w_stars" | "w_commits" | "w_recency" | "recency_half_life_days" | "fallback_factor" | "trend_window_days";

const WEIGHTS: readonly Field[] = [
  ["w_stars", "Peso de estrellas", "0.01", "Cuánto cuentan las estrellas en el orden de las apps."],
  ["w_commits", "Peso de commits (30 días)", "0.01", "Cuánto cuenta el trabajo de los últimos 30 días."],
  ["w_recency", "Peso de recencia", "0.01", "Cuánto cuenta haber publicado hace poco."],
];

const TECHNICAL: readonly Field[] = [
  ["recency_half_life_days", "Vida media de la recencia (días)", "0.01", "Cada tantos días sin publicar, la puntuación por recencia se queda en la mitad."],
  ["fallback_factor", "Factor sin releases (0–1)", "0.01", "Un repo sin releases puntúa su recencia por el último commit, multiplicada por este número."],
  ["trend_window_days", "Ventana de tendencia (días)", "1", "Días que se comparan para mostrar cómo suben las estrellas."],
];

async function Ranking({ searchParams }: { searchParams: PageProps<"/admin/ajustes/ranking">["searchParams"] }) {
  const supabase = await getAdminSupabase();
  const draft = await readDraft(searchParams);
  const { data, error } = await supabase
    .from("score_settings")
    .select("w_stars, w_commits, w_recency, recency_half_life_days, fallback_factor, trend_window_days")
    .eq("id", 1)
    .maybeSingle();
  if (error || !data) return <p role="alert">No se han podido cargar los pesos.</p>;
  const state = formState(draft, formKey("ranking"));
  const field = ([name, label, step, help]: Field) => (
    <TextField key={name} state={state} name={name} label={label} help={help} type="number" step={step} min={0} saved={data[name]} />
  );
  return (
    <Card>
      <CardContent>
        <form key={`${state.draft?.nonce ?? ""}${JSON.stringify(data)}`} action={saveScoreSettings} noValidate className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">Los tres pesos deben sumar 1. El cambio se aplica a la portada en la siguiente carga.</p>
          <FormError state={state} />
          <div className="flex flex-wrap items-start gap-4">{WEIGHTS.map(field)}</div>
          <Advanced state={state} names={TECHNICAL.map(([name]) => name)} context="del ranking">
            <div className="flex flex-wrap items-start gap-4">{TECHNICAL.map(field)}</div>
          </Advanced>
          <div>
            <SubmitButton pendingText="Guardando…">Guardar pesos</SubmitButton>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** SPEC006 / RF17 — Weights of the activity score (SPEC003). */
export default function RankingPage({ searchParams }: PageProps<"/admin/ajustes/ranking">) {
  return (
    <>
      <SettingsNav current="ranking" />
      <h1 className="text-2xl font-semibold">Ranking</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Ranking searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </>
  );
}
