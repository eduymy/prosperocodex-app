/**
 * SPEC020 / T8 — What was typed in a settings form that the server rejected. The server action stores it
 * in a short-lived cookie and the page renders the form again with it, so the panel needs no client JS
 * for this and no typed text goes in the URL. Pure and server-only in practice (it uses `node:zlib`).
 */
import { deflateRawSync, inflateRawSync } from "node:zlib";

export const DRAFT_COOKIE = "admin_draft";
/** A cookie holds about 4 KB with its name and attributes. */
const MAX_ENCODED = 3800;
const NOT_KEPT = " (Era demasiado largo para conservar lo escrito.)";

export type DraftValues = Record<string, string[]>;
export type Draft = {
  /** Also sent in `?intento=`, so an old cookie is never applied to another page load. */
  nonce: string;
  /** Which form of the page, see `formKey`. */
  form: string;
  /** Name of the field that failed, when the error can be pinned to one. */
  field?: string;
  error: string;
  /** `null` when it did not fit in the cookie: the form then shows the saved values. */
  values: DraftValues | null;
};

/** Identifier of a form: its kind and, for the form of an item of a list, the item. */
export const formKey = (kind: string, item?: string) => (item ? `${kind}:${item}` : kind);

/** DOM id of a field (or of the form itself with `name = "form"`). */
export const fieldId = (form: string, name: string) => `${form}-${name}`.replace(/[^A-Za-z0-9_-]+/g, "-");

export function draftValues(form: FormData): DraftValues {
  const values: DraftValues = {};
  for (const [name, value] of form.entries()) {
    // `$ACTION_…` are React's own fields of a form sent without JS.
    if (name.startsWith("$") || typeof value !== "string") continue;
    (values[name] ??= []).push(value);
  }
  return values;
}

const pack = (draft: Draft) => deflateRawSync(JSON.stringify(draft)).toString("base64url");

export function encodeDraft(draft: Draft): string {
  const full = pack(draft);
  if (full.length <= MAX_ENCODED) return full;
  return pack({ ...draft, error: draft.error.slice(0, 300) + NOT_KEPT, values: null });
}

export function decodeDraft(raw: string | undefined, nonce: string | undefined): Draft | null {
  if (!raw || !nonce) return null;
  try {
    const json = inflateRawSync(Buffer.from(raw, "base64url"), { maxOutputLength: 100_000 }).toString("utf8");
    const draft = JSON.parse(json) as Draft;
    return draft && draft.nonce === nonce && typeof draft.form === "string" ? draft : null;
  } catch {
    return null;
  }
}

/** One form of a page: `draft` is set only when this is the form that was rejected. */
export type FormState = { key: string; draft: Draft | null };

export const formState = (draft: Draft | null, key: string): FormState => ({ key, draft: draft?.form === key ? draft : null });

export function valueOf(state: FormState, name: string, saved: string | number | null | undefined): string | number | undefined {
  const values = state.draft?.values;
  return values ? (values[name]?.[0] ?? "") : (saved ?? undefined);
}

/** A checkbox that was not ticked is not sent, so with a draft "absent" means unticked. */
export function checkedOf(state: FormState, name: string, saved: boolean, item?: string): boolean {
  const values = state.draft?.values;
  if (!values) return saved;
  return item === undefined ? name in values : (values[name]?.includes(item) ?? false);
}

export const errorOf = (state: FormState, name: string) => (state.draft?.field === name ? state.draft.error : undefined);

/** Whether a folded block holds the field that failed, so it has to be rendered open. */
export const hasError = (state: FormState, names: readonly string[]) => !!state.draft?.field && names.includes(state.draft.field);
