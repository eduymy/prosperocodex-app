import { Suspense } from "react";
import { createCategory, deleteCategory, updateCategory } from "@/app/admin/actions/settings";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { Advanced, CheckField, FormError, SelectField, SUMMARY, TextareaField, TextField } from "@/components/admin/settings/fields";
import { readDraft } from "@/components/admin/settings/read-draft";
import { SettingsNav } from "@/components/admin/settings/settings-nav";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { NativeSelectOption } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { formKey, formState, type FormState } from "@/lib/admin/form-draft";
import { getAdminSupabase } from "@/lib/admin/supabase";
import type { RepoCategory } from "@/lib/categories";
import { CATEGORY_ICONS, categoryIcon } from "@/lib/category-icons";
import { getCategories } from "@/lib/get-categories";
import { RADAR_KINDS } from "@/lib/admin/validation";
import { RADAR_KIND_LABEL } from "@/lib/admin/firmware";

const FORM = "flex flex-col gap-4";

function CategoryFields({ state, category, repos }: { state: FormState; category?: RepoCategory; repos?: number }) {
  return (
    <>
      <div className="flex flex-wrap items-start gap-4">
        <TextField
          state={state}
          name="slug"
          label="Identificador (slug)"
          saved={category?.slug}
          {...(category ? { readOnly: true } : { maxLength: 40, placeholder: "mi-categoria" })}
          help={
            category
              ? `No se puede cambiar. ${repos ? `${repos} ${repos === 1 ? "repo usa" : "repos usan"} esta categoría.` : "Ningún repo la usa."}`
              : "Nombre interno de la categoría, en minúsculas y con guiones. No se podrá cambiar."
          }
        />
        <TextField state={state} name="label" label="Etiqueta" saved={category?.label} maxLength={40} help="El nombre que se ve en la web y en los selectores." />
        <SelectField state={state} name="icon" label="Icono" saved={category?.icon ?? "tag"} help="El dibujo que acompaña a la categoría y a sus portadas.">
          {CATEGORY_ICONS.map((i) => (
            <NativeSelectOption key={i.key} value={i.key}>
              {i.label}
            </NativeSelectOption>
          ))}
        </SelectField>
        <SelectField
          state={state}
          name="radar_kind"
          label="Tipo de radar"
          saved={category?.radar_kind ?? ""}
          help="Si eliges uno, sus repos salen en el radar de firmware como detectados sin verificar cuando una release declara un rango."
        >
          <NativeSelectOption value="">Ninguno</NativeSelectOption>
          {RADAR_KINDS.map((k) => (
            <NativeSelectOption key={k} value={k}>
              {RADAR_KIND_LABEL[k]}
            </NativeSelectOption>
          ))}
        </SelectField>
        <CheckField
          state={state}
          name="enabled"
          label={<>Activa{category && <span className="sr-only"> {category.slug}</span>}</>}
          saved={category?.enabled ?? true}
          help="Desactivada, deja de salir en los selectores y en las pestañas del ranking."
        />
      </div>
      <TextareaField
        state={state}
        name="keywords"
        label="Palabras clave (separadas por comas)"
        rows={2}
        saved={category?.keywords.join(", ")}
        placeholder="store, shop"
        help="Si un candidato las tiene en el nombre, la descripción o los topics, se le sugiere esta categoría."
      />
      <Advanced state={state} names={["hue", "sort_order"]} context={category ? `de la categoría ${category.label}` : "de la nueva categoría"}>
        <div className="flex flex-wrap items-start gap-4">
          <TextField state={state} name="hue" label="Tono (0–359)" type="number" min={0} max={359} step={1} saved={category?.hue ?? 200} help="Color de las portadas e iconos de esta categoría (0 rojo, 120 verde, 240 azul)." />
          <TextField state={state} name="sort_order" label="Orden" type="number" step={1} saved={category?.sort_order ?? 100} help="Cuanto menor es el número, antes sale en los selectores y en las pestañas." />
        </div>
      </Advanced>
    </>
  );
}

async function Categories({ searchParams }: { searchParams: PageProps<"/admin/ajustes/categorias">["searchParams"] }) {
  const supabase = await getAdminSupabase();
  const draft = await readDraft(searchParams);
  const cats = await getCategories();
  const { data: repoRows, error } = await supabase.from("github_repos").select("category");
  if (!cats.ok || error) return <p role="alert">No se han podido cargar las categorías.</p>;
  const counts = new Map<string, number>();
  for (const r of (repoRows ?? []) as { category: string }[]) counts.set(r.category, (counts.get(r.category) ?? 0) + 1);
  const created = formState(draft, formKey("category"));

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Las palabras clave se comparan como palabra completa, sin distinguir mayúsculas. Una categoría con repos no se puede borrar: desactívala y
        deja de salir en los selectores.
      </p>
      <h2 className="text-lg font-medium">Existentes ({cats.categories.length})</h2>
      <ul className="flex flex-col gap-3">
        {cats.categories.map((c) => {
          const Icon = categoryIcon(c.icon);
          const repos = counts.get(c.slug) ?? 0;
          const state = formState(draft, formKey("category", c.slug));
          return (
            <li key={c.slug}>
              <details key={state.draft?.nonce ?? ""} className="rounded-md border" open={!!state.draft}>
                <summary className={SUMMARY}>
                  <span
                    aria-hidden
                    className="inline-flex size-8 items-center justify-center rounded-md border text-white"
                    style={{ backgroundColor: `oklch(0.45 0.12 ${c.hue})` }}
                  >
                    <Icon className="size-4" />
                  </span>
                  <span className="sr-only">Editar </span>
                  <span>{c.label}</span>
                  <code className="text-xs font-normal text-muted-foreground">{c.slug}</code>
                  <Badge variant={c.enabled ? "secondary" : "outline"}>{c.enabled ? "Activa" : "Desactivada"}</Badge>
                  <span className="text-xs font-normal text-muted-foreground">
                    Radar: {c.radar_kind ? RADAR_KIND_LABEL[c.radar_kind] : "ninguno"} · {repos} {repos === 1 ? "repo" : "repos"} ·{" "}
                    {c.keywords.length ? `palabras clave: ${c.keywords.join(", ")}` : "sin palabras clave"}
                  </span>
                </summary>
                <div className="flex flex-col gap-4 border-t p-3">
                  {/* The key remounts the form after saving: React resets a select to its first defaultValue otherwise. */}
                  <form key={`${state.draft?.nonce ?? ""}${JSON.stringify(c)}`} action={updateCategory} noValidate className={FORM}>
                    <FormError state={state} />
                    <CategoryFields state={state} category={c} repos={repos} />
                    <div>
                      <SubmitButton variant="outline" pendingText="Guardando…">
                        Guardar categoría {c.label}
                      </SubmitButton>
                    </div>
                  </form>
                  <form action={deleteCategory} className="border-t pt-4">
                    <input type="hidden" name="slug" value={c.slug} />
                    <ConfirmDialog
                      size="sm"
                      verb="Borrar"
                      itemLabel={`la categoría ${c.label} (${c.slug}); no se puede deshacer`}
                      confirmText="Borrar categoría"
                      pendingText="Borrando…"
                    >
                      Borrar categoría {c.label}
                    </ConfirmDialog>
                  </form>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      <h2 className="text-lg font-medium">Nueva categoría</h2>
      <Card>
        <CardContent>
          <form key={created.draft?.nonce ?? ""} action={createCategory} noValidate className={FORM}>
            <FormError state={created} />
            <CategoryFields state={created} />
            <div>
              <SubmitButton pendingText="Creando…">Crear categoría</SubmitButton>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

/** SPEC016 / RF4 — Repo categories: list, create, edit (not the slug) and delete. */
export default function CategoriesPage({ searchParams }: PageProps<"/admin/ajustes/categorias">) {
  return (
    <>
      <SettingsNav current="categorias" />
      <h1 className="text-2xl font-semibold">Categorías</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Categories searchParams={searchParams} />}</AdminGate>
      </Suspense>
    </>
  );
}
