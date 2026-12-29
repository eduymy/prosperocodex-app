import { describe, expect, it } from "vitest";
import type { AppliedFilter } from "./search";
import {
  clearFiltersHref,
  githubRepoOf,
  hrefFromFields,
  hrefWithFilters,
  onlyHref,
  removeFilterHref,
  searchHref,
} from "./search-url";

const applied: AppliedFilter[] = [
  { type: "fuente", value: "release", label: "Fuente: Release" },
  { type: "fuente", value: "video", label: "Fuente: Vídeo" },
  { type: "desde", value: "mes", label: "Último mes" },
  { type: "repo", value: "EchoStretch/kstuff", label: "Repositorio: EchoStretch/kstuff" },
];
const base = { q: "kstuff 10.01", fw: "10.01", order: "fecha" as const, applied };

describe("search URLs", () => {
  it("keeps q, fw, order and every applied pair", () => {
    const sp = new URL(searchHref(base), "http://x").searchParams;
    expect(sp.get("q")).toBe("kstuff 10.01");
    expect(sp.get("fw")).toBe("10.01");
    expect(sp.get("orden")).toBe("fecha");
    expect(sp.getAll("fuente")).toEqual(["release", "video"]);
    expect(sp.get("desde")).toBe("mes");
    expect(sp.get("repo")).toBe("EchoStretch/kstuff");
  });

  it("omits the default order and an empty firmware", () => {
    expect(searchHref({ q: "kstuff", fw: " ", order: "relevancia" })).toBe("/buscar?q=kstuff");
  });

  it("keeps sinfw through every link, and drops it once a firmware is chosen (SPEC009)", () => {
    const input = { q: "jailbreak 9.00", sinfw: "9.00", applied };
    for (const href of [
      searchHref(input),
      removeFilterHref(input, { type: "desde", value: "mes" }),
      clearFiltersHref(input),
      onlyHref(input, { type: "canal", value: "UC1" }),
    ]) {
      const sp = new URL(href, "http://x").searchParams;
      expect(sp.get("sinfw")).toBe("9.00");
      expect(sp.has("fw")).toBe(false);
    }
    expect(searchHref({ ...input, fw: "10.01" })).not.toContain("sinfw");
  });

  it("removes only the chosen pair (one source of several)", () => {
    const sp = new URL(removeFilterHref(base, { type: "fuente", value: "release" }), "http://x").searchParams;
    expect(sp.getAll("fuente")).toEqual(["video"]);
    expect(sp.get("desde")).toBe("mes");
    expect(sp.get("orden")).toBe("fecha");
  });

  it("clears every filter but keeps q, fw and order", () => {
    expect(clearFiltersHref(base)).toBe("/buscar?q=kstuff+10.01&fw=10.01&orden=fecha");
  });

  it("onlyHref replaces a previous repo", () => {
    const sp = new URL(onlyHref(base, { type: "repo", value: "a/b" }), "http://x").searchParams;
    expect(sp.getAll("repo")).toEqual(["a/b"]);
    expect(sp.getAll("fuente")).toEqual(["release", "video"]);
  });

  it("encodes hostile values", () => {
    const href = searchHref({ q: "a&b=c#d" });
    expect(new URL(href, "http://x").searchParams.get("q")).toBe("a&b=c#d");
  });

  it("deduces owner/repo from GitHub URLs only", () => {
    expect(githubRepoOf("https://github.com/EchoStretch/kstuff")).toBe("EchoStretch/kstuff");
    expect(githubRepoOf("https://github.com/EchoStretch/kstuff/releases/tag/v1")).toBe("EchoStretch/kstuff");
    expect(githubRepoOf("https://example.com/a/b")).toBeNull();
    expect(githubRepoOf("https://github.com/a")).toBeNull();
    expect(githubRepoOf("https://github.com/../x")).toBeNull();
  });
});

describe("search form URLs (SPEC025)", () => {
  const params = (query: string) => new URLSearchParams(query);

  it("drops empty and default fields of a submit", () => {
    expect(hrefFromFields(params("q=kstuff&fw=&orden=relevancia&desde="))).toBe("/buscar?q=kstuff");
  });

  it("keeps sinfw, repo and canal of a submit", () => {
    const sp = new URL(hrefFromFields(params("q=a&sinfw=9.00&repo=a%2Fb&canal=UC1&orden=fecha")), "http://x").searchParams;
    expect([sp.get("sinfw"), sp.get("repo"), sp.get("canal"), sp.get("orden")]).toEqual(["9.00", "a/b", "UC1", "fecha"]);
  });

  it("applies the filters of the form without the unsent q and fw", () => {
    const href = hrefWithFilters(
      params("q=kstuff&sinfw=9.00&repo=a%2Fb&desde=mes&fuente=video"),
      params("q=texto+sin+enviar&fw=13.60&orden=fecha&desde=&fuente=readme&fuente=release&estado=activo"),
    );
    const sp = new URL(href, "http://x").searchParams;
    expect(sp.get("q")).toBe("kstuff");
    expect(sp.has("fw")).toBe(false);
    expect(sp.get("sinfw")).toBe("9.00");
    expect(sp.get("repo")).toBe("a/b");
    expect(sp.getAll("fuente")).toEqual(["readme", "release"]);
    expect(sp.has("desde")).toBe(false);
    expect(sp.get("estado")).toBe("activo");
    expect(sp.get("orden")).toBe("fecha");
  });

  it("removes a filter that was unchecked", () => {
    expect(hrefWithFilters(params("q=a&fw=10.01&estado=activo&orden=fecha"), params("orden=relevancia"))).toBe(
      "/buscar?q=a&fw=10.01",
    );
  });
});
