import { Suspense } from "react";
import { saveScoreSettings } from "../../actions";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";
import { getAdminSupabase } from "@/lib/admin/supabase";

const FIELDS = [
  ["w_stars", "Peso de estrellas", "0.01"],
  ["w_commits", "Peso de commits (30 días)", "0.01"],
  ["w_recency", "Peso de recencia", "0.01"],
  ["recency_half_life_days", "Vida media de la recencia (días)", "0.01"],
  ["fallback_factor", "Factor sin releases (0–1)", "0.01"],
  ["trend_window_days", "Ventana de tendencia (días)", "1"],
] as const;

async function Ranking() {
  const supabase = await getAdminSupabase();
  const { data, error } = await supabase
    .from("score_settings")
    .select("w_stars, w_commits, w_recency, recency_half_life_days, fallback_factor, trend_window_days")
    .eq("id", 1)
    .maybeSingle();
  if (error || !data) return <p role="alert">No se han podido cargar los pesos.</p>;
  return (
    <Card>
      <CardContent>
        <form action={saveScoreSettings} className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            Las métricas se normalizan antes de ponderarlas (regla 4). Los tres pesos deben sumar 1. El cambio se aplica a la
            portada en la siguiente carga.
          </p>
          <div className="flex flex-wrap gap-4">
            {FIELDS.map(([name, text, step]) => (
              <div key={name} className="flex flex-col gap-1.5">
                <Label htmlFor={name}>{text}</Label>
                <Input id={name} name={name} type="number" step={step} min={0} defaultValue={data[name]} required className="w-48" />
              </div>
            ))}
          </div>
          <div>
            <SubmitButton pendingText="Guardando…">Guardar pesos</SubmitButton>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** SPEC006 / RF17 — Weights of the activity score (SPEC003). */
export default function RankingPage({ searchParams }: PageProps<"/admin/ranking">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Pesos del ranking</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Ranking />}</AdminGate>
      </Suspense>
    </>
  );
}
