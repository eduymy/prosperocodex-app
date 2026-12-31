import type { ComponentProps, ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { checkedOf, errorOf, fieldId, hasError, valueOf, type FormState } from "@/lib/admin/form-draft";
import { cn } from "@/lib/utils";

/**
 * SPEC020 / T8 — Fields of the settings forms (Server Components): each one has a sentence in plain
 * words tied with `aria-describedby`, and shows next to itself the error of a rejected form, with the
 * typed value and the focus. The forms use `noValidate`, so every error comes from the server and a
 * field inside a folded block never blocks the sending silently.
 */

// A jump to a field (`#id`, or focusing it) must leave its label, above it, on screen.
const ANCHOR = { scrollMarginTop: "5rem" } as const;

const checkbox = "size-5 accent-action focus-visible:outline-2 focus-visible:outline-offset-2";

export const SUMMARY =
  "flex min-h-11 cursor-pointer flex-wrap items-center gap-2 px-3 py-1.5 text-sm font-medium before:content-['▸'] [details[open]>&]:before:content-['▾'] focus-visible:outline-2 focus-visible:outline-offset-2";

type Common = {
  state: FormState;
  name: string;
  label: ReactNode;
  /** One sentence: what changes when this is touched. */
  help: ReactNode;
  /** Classes of the wrapper (width). */
  wrapper?: string;
};

function control(state: FormState, name: string) {
  const id = fieldId(state.key, name);
  const error = errorOf(state, name);
  return {
    id,
    error,
    props: {
      id,
      name,
      style: ANCHOR,
      "aria-describedby": error ? `${id}-help ${id}-error` : `${id}-help`,
      "aria-invalid": error ? true : undefined,
      autoFocus: !!error,
    },
  };
}

function Notes({ id, help, error }: { id: string; help: ReactNode; error?: string }) {
  return (
    <>
      <p id={`${id}-help`} className="max-w-prose text-xs text-muted-foreground">
        {help}
      </p>
      {error && (
        <p id={`${id}-error`} className="max-w-prose text-xs font-medium text-destructive">
          ✗ {error}
        </p>
      )}
    </>
  );
}

type InputProps = Common & { saved?: string | number | null } & Omit<ComponentProps<"input">, "name" | "defaultValue">;

export function TextField({ state, name, label, help, wrapper, saved, ...input }: InputProps) {
  const c = control(state, name);
  return (
    <div className={cn("flex w-full flex-col gap-1.5 sm:w-64", wrapper)}>
      <Label htmlFor={c.id} className="leading-snug">{label}</Label>
      <Input {...input} {...c.props} defaultValue={valueOf(state, name, saved)} />
      <Notes id={c.id} help={help} error={c.error} />
    </div>
  );
}

type AreaProps = Common & { saved?: string } & Omit<ComponentProps<"textarea">, "name" | "defaultValue">;

export function TextareaField({ state, name, label, help, wrapper, saved, ...area }: AreaProps) {
  const c = control(state, name);
  return (
    <div className={cn("flex w-full flex-col gap-1.5", wrapper)}>
      <Label htmlFor={c.id} className="leading-snug">{label}</Label>
      <Textarea {...area} {...c.props} defaultValue={valueOf(state, name, saved)} />
      <Notes id={c.id} help={help} error={c.error} />
    </div>
  );
}

export function SelectField({ state, name, label, help, wrapper, saved, children }: Common & { saved: string; children: ReactNode }) {
  const c = control(state, name);
  return (
    <div className={cn("flex w-full flex-col gap-1.5 sm:w-64", wrapper)}>
      <Label htmlFor={c.id} className="leading-snug">{label}</Label>
      <NativeSelect {...c.props} defaultValue={valueOf(state, name, saved)}>
        {children}
      </NativeSelect>
      <Notes id={c.id} help={help} error={c.error} />
    </div>
  );
}

export function CheckField({ state, name, label, help, wrapper, saved }: Common & { saved: boolean }) {
  const c = control(state, name);
  return (
    <div className={cn("flex w-full flex-col gap-1 sm:w-64", wrapper)}>
      <Label htmlFor={c.id} className="min-h-6 gap-2 font-normal leading-snug">
        <input type="checkbox" {...c.props} defaultChecked={checkedOf(state, name, saved)} className={checkbox} />
        <span>{label}</span>
      </Label>
      <Notes id={c.id} help={help} error={c.error} />
    </div>
  );
}

/** Several checkboxes with the same name, under one sentence. */
export function CheckGroup({
  state,
  name,
  legend,
  help,
  options,
  saved,
}: {
  state: FormState;
  name: string;
  legend: string;
  help: ReactNode;
  options: readonly { slug: string; label: string }[];
  saved: readonly string[];
}) {
  const c = control(state, name);
  return (
    <fieldset aria-describedby={c.props["aria-describedby"]} className="flex flex-col gap-2 text-sm">
      <legend className="mb-1 font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {options.map((o, i) => (
          <Label key={o.slug} className="min-h-6 gap-2 font-normal leading-snug">
            <input
              type="checkbox"
              id={i === 0 ? c.id : undefined}
              name={name}
              value={o.slug}
              defaultChecked={checkedOf(state, name, saved.includes(o.slug), o.slug)}
              style={ANCHOR}
              aria-invalid={c.error ? true : undefined}
              autoFocus={!!c.error && i === 0}
              className={checkbox}
            />
            {o.label}
          </Label>
        ))}
      </div>
      <Notes id={c.id} help={help} error={c.error} />
    </fieldset>
  );
}

/**
 * One choice among a few, each shown with what `content` draws (an icon, a colour) and its name. With
 * `tiles` they are small squares in a grid, for long lists of drawings: `content` keeps the name for
 * screen readers and `title` shows it on hover.
 */
export function RadioChips({
  state,
  name,
  legend,
  help,
  options,
  saved,
  tiles,
}: {
  state: FormState;
  name: string;
  legend: string;
  help: ReactNode;
  options: readonly { value: string; title?: string; content: ReactNode }[];
  saved: string;
  tiles?: boolean;
}) {
  const c = control(state, name);
  const current = valueOf(state, name, saved);
  return (
    <fieldset aria-describedby={c.props["aria-describedby"]} className="flex min-w-0 flex-col gap-2 text-sm">
      <legend className="mb-1 font-medium">{legend}</legend>
      <div className={tiles ? "grid grid-cols-[repeat(auto-fill,minmax(3rem,1fr))] gap-2" : "flex flex-wrap gap-2"}>
        {options.map((o, i) => (
          <label
            key={o.value}
            title={o.title}
            className={cn(
              "flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-input px-2 py-1 has-checked:border-foreground has-checked:bg-muted has-checked:font-medium",
              tiles && "min-h-10 justify-center gap-1 px-1",
            )}
          >
            <input
              type="radio"
              id={i === 0 ? c.id : undefined}
              name={name}
              value={o.value}
              defaultChecked={current === o.value}
              style={ANCHOR}
              autoFocus={!!c.error && i === 0}
              className="size-4 shrink-0 accent-action focus-visible:outline-2 focus-visible:outline-offset-2"
            />
            {o.content}
          </label>
        ))}
      </div>
      <Notes id={c.id} help={help} error={c.error} />
    </fieldset>
  );
}

/** The technical fields, folded (D3). It is inside the form, so its fields are sent as the others. */
export function Advanced({
  state,
  names,
  context,
  children,
}: {
  state: FormState;
  names: readonly string[];
  /** Tells apart the blocks of a page for screen readers ("de la categoría Store"). */
  context?: string;
  children: ReactNode;
}) {
  return (
    <details className="rounded-md border" open={hasError(state, names)}>
      <summary className={SUMMARY}>
        Avanzado{context && <span className="sr-only"> {context}</span>}
      </summary>
      <div className="flex flex-col gap-4 border-t p-3">{children}</div>
    </details>
  );
}

/** Error of a rejected form that no field explains. */
export function FormError({ state }: { state: FormState }) {
  if (!state.draft || state.draft.field) return null;
  return (
    <p id={fieldId(state.key, "form")} style={ANCHOR} className="text-sm font-medium text-destructive">
      ✗ {state.draft.error}
    </p>
  );
}
