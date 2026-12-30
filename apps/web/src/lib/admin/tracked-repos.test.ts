import { describe, expect, it } from "vitest";
import { likePattern, originLabel, trackedFilters, trackedHref, untrackMessage } from "./tracked-repos";

describe("tracked repos", () => {
  it("reads the filters and ignores what it does not know", () => {
    expect(trackedFilters({ q: " kstuff ", origen: "catalog", pagina: "3" })).toEqual({ q: "kstuff", origin: "catalog", page: 3 });
    expect(trackedFilters({ origen: "nope", pagina: "-1" })).toEqual({ q: "", origin: "", page: 1 });
  });

  it("builds the URL of a filtered page", () => {
    expect(trackedHref({ q: "", origin: "", page: 1 })).toBe("/admin/repos?estado=seguidos");
    expect(trackedHref({ q: "a b", origin: "manual", page: 2 })).toBe("/admin/repos?estado=seguidos&q=a+b&origen=manual&pagina=2");
  });

  it("escapes the search and names each origin", () => {
    expect(likePattern("50%_a")).toBe("%50\\%\\_a%");
    expect(originLabel("candidate")).toBe("Candidato");
  });

  it("says that a catalog repo does not come back", () => {
    expect(untrackMessage("catalog")).toContain("No volverá a entrar solo");
    expect(untrackMessage("manual")).not.toContain("catálogo");
  });
});
