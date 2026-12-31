import { randomUUID } from "node:crypto";
import Link from "next/link";
import { deleteAlertType, saveAlertType, saveAlertTypeInWindow } from "@/app/admin/actions/settings";
import { EntryDialogCancel, EntryDialogForm, EntryDialogSubmit } from "@/components/admin/firmware/entry-dialog-form";
import { RowForm, RowList, RowNote } from "@/components/admin/row-actions";
import { AlertTypeWindow } from "@/components/admin/settings/alert-type-window";
import { CheckField, FormError, RadioChips, TextareaField, TextField } from "@/components/admin/settings/fields";
import { TONE_CLASSES } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SubmitButton } from "@/components/ui/submit-button";
import { deleteTypeWarning, sortAlertTypes } from "@/lib/admin/alert-types";
import { formKey, formState, type Draft, type FormState } from "@/lib/admin/form-draft";
import { ALERT_TONES, ALERT_TYPE_ICONS, alertTone, alertTypeIcon } from "@/lib/alert-type-icons";
import { cn } from "@/lib/utils";

export type AlertTypeRow = {
  type: string;
  label: string;
  icon: string;
  tone: string;
  keywords: string[];
  phrases: string[];
  priority: number;
  weight: number;
  enabled: boolean;
  builtin: boolean;
};

const PAGE = "/admin/ajustes/alertas";
/** The form on the page itself, for those without JS. */
const EDITOR = "tipo-editor";

const decimal = (n: number) => String(n).replace(".", ",");

function TypeFields({ state, type, nextPriority }: { state: FormState; type?: AlertTypeRow; nextPriority: number }) {
  return (
    <>
      <TextField
        state={state}
        name="label"
        label="Nombre"
        wrapper="sm:w-full"
        maxLength={60}
        saved={type?.label}
        help={
          type ? (
            <>
              El nombre del tipo que ve quien lee las alertas. Identificador: <code>{type.type}</code> (no cambia).
            </>
          ) : (
            "El nombre del tipo que ve quien lee las alertas. De él sale el identificador, que después no cambia."
          )
        }
      />
      <CheckField
        state={state}
        name="enabled"
        label={<>Activo{type && <span className="sr-only"> {type.type}</span>}</>}
        wrapper="sm:w-full"
        saved={type?.enabled ?? true}
        help="Desactivado, sus alertas no se muestran ni se crean nuevas."
      />
      <RadioChips
        state={state}
        name="icon"
        legend="Icono"
        help="El dibujo que acompaña al tipo en los filtros y en las etiquetas."
        tiles
        saved={type?.icon ?? "bell"}
        options={ALERT_TYPE_ICONS.map(({ key, label, Icon }) => ({
          value: key,
          title: label,
          content: (
            <>
              <Icon aria-hidden className="size-4 shrink-0" />
              <span className="sr-only">{label}</span>
            </>
          ),
        }))}
      />
      <RadioChips
        state={state}
        name="tone"
        legend="Tono"
        help="El color de su etiqueta."
        saved={type?.tone ?? "neutral"}
        options={ALERT_TONES.map(({ key, label }) => ({
          value: key,
          content: <span className={cn("rounded-full border px-2 py-0.5 text-xs", TONE_CLASSES[key])}>{label}</span>,
        }))}
      />
      <TextareaField
        state={state}
        name="keywords"
        label="Palabras clave (una por línea)"
        rows={3}
        saved={type?.keywords.join("\n")}
        help="Un vídeo o una release es de este tipo si su título contiene alguna. {fw} representa una versión de firmware."
      />
      <TextareaField
        state={state}
        name="phrases"
        label="Frases que mandan (una por línea)"
        rows={3}
        saved={type?.phrases.join("\n")}
        help="Si el título contiene una, este tipo gana a los que solo coinciden por palabras clave. El aviso de riesgo gana siempre."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          state={state}
          name="priority"
          label="Prioridad"
          wrapper="sm:w-full"
          type="number"
          step={1}
          min={1}
          saved={type?.priority ?? nextPriority}
          help="1 es la primera: decide qué tipo gana y el orden de los filtros."
        />
        <TextField
          state={state}
          name="weight"
          label="Peso"
          wrapper="sm:w-full"
          type="number"
          step="0.01"
          min={0.01}
          saved={type?.weight ?? 1}
          help="Solo decide lo arriba que sale la alerta: no cambia qué tipo gana."
        />
      </div>
    </>
  );
}

/** Only for the types that are not built in. The warning is also on screen, for those without a confirmation. */
function DeleteType({ type, warning }: { type: AlertTypeRow; warning: string }) {
  return (
    <RowForm action={deleteAlertType} name="deleteAlertType" row={type.type} label={type.label} className="flex flex-col items-start gap-2 border-t py-3">
      <input type="hidden" name="type" value={type.type} />
      <p className="text-xs text-muted-foreground">{warning}</p>
      <ConfirmDialog size="sm" verb="Borrar" itemLabel={`el tipo «${type.label}»`} description={warning} confirmText="Borrar tipo" pendingText="Borrando…">
        {/* The window and the form already say which one: a long name would not fit in the button. */}
        Borrar tipo<span className="sr-only"> {type.label}</span>
      </ConfirmDialog>
    </RowForm>
  );
}

/** SPEC033 / RF3, RF4 — The alert types, in the order in which they win, each edited in its window. */
export function AlertTypesSection({
  types,
  alerts,
  draft,
  params,
}: {
  types: readonly AlertTypeRow[];
  /** Active alerts, hidden ones too. */
  alerts: readonly { type: string; hidden: boolean }[];
  /** A form rejected without JS. */
  draft: Draft | null;
  params: { editar?: string | string[]; nuevo?: string | string[] };
}) {
  const stamp = randomUUID();
  const sorted = sortAlertTypes(types);
  const nextPriority = Math.max(0, ...types.map((t) => t.priority)) + 1;
  const risk = types.find((t) => t.type === "warning")?.label ?? "Aviso de riesgo";
  const warningOf = (t: AlertTypeRow) => deleteTypeWarning(alerts.filter((a) => a.type === t.type));

  // The form on the page: asked for by the link (without JS) or because it was rejected.
  const rejected = draft?.form === "alert-type" || draft?.form.startsWith("alert-type:") ? draft.form : null;
  const asked = rejected ? rejected.slice("alert-type:".length) : typeof params.editar === "string" ? params.editar : "";
  const edited = types.find((t) => t.type === asked);
  const creating = rejected ? rejected === "alert-type" : params.nuevo !== undefined;
  const state = formState(draft, formKey("alert-type", edited?.type));

  return (
    <section aria-labelledby="tipos" className="flex flex-col gap-3">
      <h2 id="tipos" className="text-lg font-semibold">Tipos de alerta</h2>
      <ul className="flex max-w-prose flex-col gap-1 text-sm text-muted-foreground">
        <li>Prioridad: 1 es la primera; decide qué tipo gana cuando un texto coincide con varios y el orden de los filtros.</li>
        <li>Peso: solo decide lo arriba que sale la alerta.</li>
        <li>Frases que mandan: se miran antes que las palabras clave de todos los tipos; «{risk}» gana siempre.</li>
        <li>Los cambios se aplican a las alertas vigentes en la siguiente ingesta.</li>
      </ul>
      <RowList stamp={stamp} headingId="tipos">
        {(edited || creating) && (
          <Card id={EDITOR} style={{ scrollMarginTop: "5rem" }}>
            <CardContent className="flex flex-col gap-4">
              <h3 className="font-semibold wrap-anywhere">{edited ? `Editar tipo ${edited.label}` : "Nuevo tipo"}</h3>
              <form
                key={`${state.draft?.nonce ?? ""}${JSON.stringify(edited ?? null)}`}
                action={saveAlertType}
                noValidate
                className="flex flex-col gap-4"
              >
                {edited && <input type="hidden" name="type" value={edited.type} />}
                <FormError state={state} />
                <TypeFields state={state} type={edited} nextPriority={nextPriority} />
                <div className="flex flex-wrap gap-2">
                  <SubmitButton pendingText={edited ? "Guardando…" : "Creando…"}>{edited ? "Guardar tipo" : "Crear tipo"}</SubmitButton>
                  <Button asChild variant="outline">
                    <Link href={`${PAGE}#tipos`}>Cancelar</Link>
                  </Button>
                </div>
              </form>
              {edited && !edited.builtin && <DeleteType type={edited} warning={warningOf(edited)} />}
            </CardContent>
          </Card>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <AlertTypeWindow
            id="alert-type-new"
            title="Nuevo tipo"
            href={`${PAGE}?nuevo=1#${EDITOR}`}
            stamp={stamp}
            className={cn(buttonVariants({ variant: "outline" }))}
            trigger="Nuevo tipo"
          >
            <TypeWindowForm nextPriority={nextPriority} />
          </AlertTypeWindow>
        </div>
        <ul className="flex flex-col rounded-md border px-3">
          {sorted.map((t) => {
            const Icon = alertTypeIcon(t.icon);
            const iconName = ALERT_TYPE_ICONS.find((i) => i.key === t.icon)?.label ?? "genérico";
            const tone = alertTone(t.tone);
            const toneName = ALERT_TONES.find((o) => o.key === tone)!.label.toLowerCase();
            return (
              <li key={t.type} data-row={t.type} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b py-2 last:border-b-0">
                <RowNote row={t.type} at="start" />
                <span aria-hidden className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-md border", TONE_CLASSES[tone])}>
                  <Icon className="size-4" />
                </span>
                <div className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 text-sm font-medium wrap-anywhere">{t.label}</span>
                    <Badge variant={t.enabled ? "secondary" : "outline"}>{t.enabled ? "Activo" : "Desactivado"}</Badge>
                  </span>
                  <span className="text-xs text-muted-foreground wrap-anywhere">
                    Prioridad {t.priority} · Peso {decimal(t.weight)} · Icono: {iconName} · Tono {toneName}
                  </span>
                </div>
                <AlertTypeWindow
                  id={`alert-type-${t.type}`}
                  title={`Editar tipo ${t.label}`}
                  href={`${PAGE}?editar=${encodeURIComponent(t.type)}#${EDITOR}`}
                  stamp={stamp}
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                  trigger={
                    <>
                      Editar<span className="sr-only"> tipo {t.label}</span>
                    </>
                  }
                >
                  <TypeWindowForm type={t} nextPriority={nextPriority} />
                  {!t.builtin && <DeleteType type={t} warning={warningOf(t)} />}
                </AlertTypeWindow>
                <RowNote row={t.type} at="end" />
              </li>
            );
          })}
        </ul>
      </RowList>
    </section>
  );
}

function TypeWindowForm({ type, nextPriority }: { type?: AlertTypeRow; nextPriority: number }) {
  // Its own ids: the form on the page may be there at the same time.
  const state = formState(null, formKey("alert-type-window", type?.type));
  return (
    <EntryDialogForm save={saveAlertTypeInWindow} noValidate>
      {type && <input type="hidden" name="type" value={type.type} />}
      <div className="flex min-w-0 flex-col gap-4 pt-3 sm:col-span-2">
        <TypeFields state={state} type={type} nextPriority={nextPriority} />
      </div>
      <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-2 border-t bg-popover px-4 py-3 sm:col-span-2 [&>*]:h-auto [&>*]:min-h-8 [&>*]:max-w-full [&>*]:whitespace-normal">
        <EntryDialogSubmit>{type ? "Guardar tipo" : "Crear tipo"}</EntryDialogSubmit>
        <EntryDialogCancel />
      </div>
    </EntryDialogForm>
  );
}
