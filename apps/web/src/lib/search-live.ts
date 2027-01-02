import { readFirmwareInput } from "./firmware-input";

/** SPEC025 / T2 — Pure decisions of the live search (`components/search/search-live.tsx`). */

/** What the form of `/buscar` shows for the search on screen. */
export type SearchControls = {
  q: string;
  fw: string;
  order: string;
  since: string;
  sources: readonly string[];
  onlyActive: boolean;
};

/**
 * Text fields to overwrite once a new search is on screen. A field is only rewritten when its value in the URL
 * changed (back, forward or a link), so text typed and not sent survives a filter change. After a submit nothing
 * is rewritten: the field already holds what was sent, or something newer typed while waiting.
 * SPEC034: leaving the page without a query for a search rewrites both. What was typed there and not sent is not
 * part of the search asked for (a recent one without firmware must leave that field empty).
 */
export function textToRestore(previous: SearchControls, next: SearchControls, submitted: boolean): { q?: string; fw?: string } {
  if (submitted) return {};
  if (previous.q === "" && next.q !== "") return { q: next.q, fw: next.fw };
  return {
    ...(previous.q !== next.q && { q: next.q }),
    ...(previous.fw !== next.fw && { fw: next.fw }),
  };
}

/**
 * SPEC027 / D6 — True when the field still holds the console code ("26.07-14.20.00") or the comma form
 * ("14,20") of the firmware on screen: the field then shows what was understood.
 */
export const showsConsoleCode = (field: string, fw: string): boolean => field !== fw && readFirmwareInput(field) === fw;

type Click = { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean };

/** True for a plain click on a link to another search of this page; the rest is left to the browser. */
export function isSearchLinkClick(event: Click, href: string | null): href is string {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey &&
    href !== null &&
    href.startsWith("/buscar?")
  );
}

/** How the pending search was asked for. */
export type Intent = "filter" | "submit" | "link";

/**
 * Whether the pending search still comes from a submit (whose text fields must not be rewritten). A filter
 * change on top of it keeps it; a link replaces what was sent.
 */
export const submittedAfter = (submitted: boolean, intent: Intent): boolean =>
  intent === "submit" || (intent === "filter" && submitted);

/** The controls a search link leads to, read from its URL: the form is set to them as soon as it is clicked. */
export function controlsFromHref(href: string): SearchControls {
  const params = new URLSearchParams(href.slice(href.indexOf("?") + 1));
  return {
    q: params.get("q") ?? "",
    fw: readFirmwareInput(params.get("fw") ?? ""),
    order: params.get("orden") === "fecha" ? "fecha" : "relevancia",
    since: params.get("desde") ?? "",
    sources: params.getAll("fuente"),
    onlyActive: params.get("estado") === "activo",
  };
}

/**
 * The fields of a submit. `repo`, `canal` and `sinfw` are hidden fields rendered with the search on screen:
 * while another one is loading (`pending`), they are taken from its URL, or a removed filter would come back.
 */
export function submitFields(form: URLSearchParams, pending: string | null): URLSearchParams {
  const fields = new URLSearchParams(form);
  if (pending === null) return fields;
  const target = new URLSearchParams(pending.slice(pending.indexOf("?") + 1));
  for (const name of ["repo", "canal", "sinfw"]) {
    fields.delete(name);
    for (const value of target.getAll(name)) fields.append(name, value);
  }
  return fields;
}
