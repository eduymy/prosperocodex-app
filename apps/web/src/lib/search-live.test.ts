import { describe, expect, it } from "vitest";
import {
  controlsFromHref,
  isSearchLinkClick,
  submitFields,
  submittedAfter,
  textToRestore,
  type SearchControls,
} from "./search-live";
import { hrefFromFields, hrefWithFilters } from "./search-url";

const base: SearchControls = { q: "kstuff", fw: "", order: "relevancia", since: "", sources: [], onlyActive: false };

describe("textToRestore", () => {
  it("leaves typed text alone when only filters changed", () => {
    expect(textToRestore(base, { ...base, order: "fecha", onlyActive: true }, false)).toEqual({});
  });

  it("rewrites the fields whose value changed in the URL (back, forward, link)", () => {
    expect(textToRestore(base, { ...base, q: "etaHEN" }, false)).toEqual({ q: "etaHEN" });
    expect(textToRestore(base, { ...base, fw: "10.01" }, false)).toEqual({ fw: "10.01" });
    expect(textToRestore({ ...base, fw: "10.01" }, base, false)).toEqual({ fw: "" });
  });

  it("rewrites both fields when leaving the page without a query (SPEC034)", () => {
    const empty = { ...base, q: "" };
    // Text typed there and not sent goes, even if the URL had no firmware before either.
    expect(textToRestore(empty, base, false)).toEqual({ q: "kstuff", fw: "" });
    expect(textToRestore({ ...empty, fw: "9.00" }, { ...base, fw: "9.00" }, false)).toEqual({ q: "kstuff", fw: "9.00" });
    expect(textToRestore(empty, base, true)).toEqual({});
  });

  it("keeps typed text between two pages without a query", () => {
    const empty = { ...base, q: "" };
    expect(textToRestore(empty, empty, false)).toEqual({});
    expect(textToRestore(empty, { ...empty, fw: "9.00" }, false)).toEqual({ fw: "9.00" });
  });

  it("never rewrites after a submit", () => {
    expect(textToRestore(base, { ...base, q: "otra", fw: "9.00" }, true)).toEqual({});
  });
});

describe("isSearchLinkClick", () => {
  const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

  it("takes a plain click on a search link", () => {
    expect(isSearchLinkClick(click, "/buscar?q=a")).toBe(true);
  });

  it("leaves new-tab clicks and other links to the browser", () => {
    expect(isSearchLinkClick({ ...click, ctrlKey: true }, "/buscar?q=a")).toBe(false);
    expect(isSearchLinkClick({ ...click, metaKey: true }, "/buscar?q=a")).toBe(false);
    expect(isSearchLinkClick({ ...click, button: 1 }, "/buscar?q=a")).toBe(false);
    expect(isSearchLinkClick(click, "/firmware?fw=10.01")).toBe(false);
    expect(isSearchLinkClick(click, "https://github.com/a/b")).toBe(false);
    expect(isSearchLinkClick(click, null)).toBe(false);
  });
});

describe("a link clicked while a search loads (SPEC027 review)", () => {
  const shown = "/buscar?q=kstuff&fuente=readme&repo=a%2Fb";
  const removed = "/buscar?q=kstuff&repo=a%2Fb";

  it("sets the controls to the link, so the next filter does not bring back what it removed", () => {
    expect(controlsFromHref(shown).sources).toEqual(["readme"]);
    const next = controlsFromHref(removed);
    expect(next.sources).toEqual([]);
    const form = new URLSearchParams([["fuente", "video"], ...next.sources.map((s) => ["fuente", s])]);
    expect(hrefWithFilters(new URLSearchParams(removed.split("?")[1]), form)).toBe("/buscar?q=kstuff&fuente=video&repo=a%2Fb");
  });

  it("reads every control, and leaves unchanged text alone", () => {
    expect(controlsFromHref("/buscar?q=a&fw=26.07-14.20.00&orden=fecha&desde=mes&estado=activo")).toEqual({
      q: "a",
      fw: "14.20",
      order: "fecha",
      since: "mes",
      sources: [],
      onlyActive: true,
    });
    expect(textToRestore(controlsFromHref(shown), controlsFromHref(removed), false)).toEqual({});
  });

  it("takes the hidden fields from the pending search on a submit", () => {
    const form = new URLSearchParams("q=kstuff&fw=&repo=a%2Fb&canal=UCx&sinfw=9.00");
    expect(hrefFromFields(submitFields(form, "/buscar?q=kstuff"))).toBe("/buscar?q=kstuff");
    expect(submitFields(form, null).toString()).toBe(form.toString());
  });

  it("forgets a pending submit, so the field gets the firmware of the link", () => {
    expect(submittedAfter(false, "submit")).toBe(true);
    expect(submittedAfter(true, "filter")).toBe(true);
    expect(submittedAfter(true, "link")).toBe(false);
    const next = controlsFromHref("/buscar?q=kstuff&fw=9.00");
    expect(textToRestore(controlsFromHref(shown), next, submittedAfter(true, "link"))).toEqual({ fw: "9.00" });
  });
});
