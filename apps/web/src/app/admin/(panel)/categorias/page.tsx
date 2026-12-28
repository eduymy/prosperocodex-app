import { Suspense } from "react";
import { createCategory, deleteCategory, updateCategory } from "../../actions";
import { Flash } from "@/components/admin/flash";
import { AdminGate } from "@/components/admin/gate";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { getAdminSupabase } from "@/lib/admin/supabase";
import type { RepoCategory } from "@/lib/categories";
import { CATEGORY_ICONS, categoryIcon } from "@/lib/category-icons";
import { getCategories } from "@/lib/get-categories";
import { RADAR_KINDS } from "@/lib/admin/validation";
import { RADAR_KIND_LABEL } from "@/lib/admin/firmware";

// A <label> that wraps its control: no ids needed, so it works in repeated rows.
const FIELD = "flex-col items-start gap-1.5 leading-snug";
const CHECK = "min-h-6 gap-2 font-normal leading-snug";
const checkbox = "size-5 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2";

function CategoryFields({ category, repos }: { category?: RepoCategory; repos?: number }) {
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <Label className={FIELD}>
          Identificador (slug)
          {category ? (
            <Input name="slug" defaultValue={category.slug} readOnly aria-describedby={`slug-note-${category.slug}`} />
          ) : (
            <Input name="slug" required maxLength={40} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="mi-categoria" />
          )}
        </Label>
        <Label className={FIELD}>
          Etiqueta
          <Input name="label" defaultValue={category?.label} required maxLength={40} />
        </Label>
        <Label className={FIELD}>
          Icono (lista cerrada)
          <NativeSelect name="icon" defaultValue={category?.icon ?? "tag"}>
            {CATEGORY_ICONS.map((i) => (
              <NativeSelectOption key={i.key} value={i.key}>
                {i.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Label>
        <Label className={FIELD}>
          Tono (0–359, color de la portada)
          <Input name="hue" type="number" min={0} max={359} step={1} defaultValue={category?.hue ?? 200} required className="w-24" />
        </Label>
        <Label className={FIELD}>
          Orden
          <Input name="sort_order" type="number" step={1} defaultValue={category?.sort_order ?? 100} required className="w-24" />
        </Label>
        <Label className={FIELD}>
          Tipo de radar
          <NativeSelect name="radar_kind" defaultValue={category?.radar_kind ?? ""}>
            <NativeSelectOption value="">Ninguno</NativeSelectOption>
            {RADAR_KINDS.map((k) => (
              <NativeSelectOption key={k} value={k}>
                {RADAR_KIND_LABEL[k]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Label>
        <Label className={CHECK}>
          <input type="checkbox" name="enabled" defaultChecked={category?.enabled ?? true} className={checkbox} /> Activa
          {category && <span className="sr-only"> {category.slug}</span>}
        </Label>
      </div>
      <Label className={FIELD}>
        Palabras clave (separadas por comas)
        <Textarea name="keywords" rows={2} defaultValue={category?.keywords.join(", ")} placeholder="store, shop" />
      </Label>
      {category && (
        <p id={`slug-note-${category.slug}`} className="text-xs text-muted-foreground">
          El slug no se puede cambiar. {repos ? `${repos} repo(s) la usan.` : "Ningún repo la usa."}
        </p>
      )}
    </>
  );
}

async function Categories() {
  const supabase = await getAdminSupabase();
  const cats = await getCategories();
  const { data: repoRows, error } = await supabase.from("github_repos").select("category");
  if (!cats.ok || error) return <p role="alert">No se han podido cargar las categorías.</p>;
  const counts = new Map<string, number>();
  for (const r of (repoRows ?? []) as { category: string }[]) counts.set(r.category, (counts.get(r.category) ?? 0) + 1);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Las palabras clave se comparan como palabra completa, sin distinguir mayúsculas, en el nombre, la descripción y los topics: sirven para
        sugerir la categoría de un candidato. El tipo de radar hace que los repos de la categoría salgan en el radar de firmware como «Detectado
        automáticamente, sin verificar» cuando una release declare un rango. Una categoría con repos no se puede borrar: desactívala y deja de salir en los selectores.
      </p>
      <h2 className="text-lg font-medium">Categorías ({cats.categories.length})</h2>
      <ul className="flex flex-col gap-3">
        {cats.categories.map((c) => {
          const Icon = categoryIcon(c.icon);
          const repos = counts.get(c.slug) ?? 0;
          return (
            <li key={c.slug}>
              <Card>
                <CardContent className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      aria-hidden
                      className="inline-flex size-8 items-center justify-center rounded-md border text-white"
                      style={{ backgroundColor: `oklch(0.45 0.12 ${c.hue})` }}
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className="font-medium">{c.label}</span>
                    <code className="text-xs text-muted-foreground">{c.slug}</code>
                    <Badge variant={c.enabled ? "secondary" : "outline"}>{c.enabled ? "Activa" : "Desactivada"}</Badge>
                    <span className="text-xs text-muted-foreground">
                      Radar: {c.radar_kind ? RADAR_KIND_LABEL[c.radar_kind] : "ninguno"} · tono {c.hue} · orden {c.sort_order} · {repos} repo(s) ·{" "}
                      {c.keywords.length ? `palabras clave: ${c.keywords.join(", ")}` : "sin palabras clave"}
                    </span>
                  </div>
                  <details className="group rounded-md border">
                    <summary className="flex min-h-11 items-center before:mr-2 before:content-['▸'] group-open:before:content-['▾'] cursor-pointer px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2">
                      Editar {c.label}
                    </summary>
                    {/* The key remounts the form after saving: React resets a select to its first defaultValue otherwise. */}
                    <form key={JSON.stringify(c)} action={updateCategory} className="flex flex-col gap-4 border-t p-3">
                      <CategoryFields category={c} repos={repos} />
                      <div>
                        <SubmitButton variant="outline" pendingText="Guardando…">
                          Guardar categoría {c.label}
                        </SubmitButton>
                      </div>
                    </form>
                  </details>
                  <form action={deleteCategory}>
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
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>
      <h2 className="text-lg font-medium">Nueva categoría</h2>
      <Card>
        <CardContent>
          <form action={createCategory} className="flex flex-col gap-4">
            <CategoryFields />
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
export default function CategoriesPage({ searchParams }: PageProps<"/admin/categorias">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Categorías</h1>
      <Suspense fallback={null}>
        <Flash searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <AdminGate>{() => <Categories />}</AdminGate>
      </Suspense>
    </>
  );
}
