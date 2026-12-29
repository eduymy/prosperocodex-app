import { describe, expect, it } from "vitest";
import {
  applyHref,
  confirmHref,
  dismissalNote,
  entryIdFromRepo,
  newEntryHref,
  type Detected,
  formatRange,
  isStale,
  minusDays,
  todayMadrid,
  rejectedEditHref,
  rejectedEditValues,
  releaseHref,
} from "./firmware";

describe("dates", () => {
  it("uses the Madrid day", () => {
    expect(todayMadrid(new Date("2026-12-16T23:30:00Z"))).toBe("2026-12-17");
    expect(todayMadrid(new Date("2026-12-16T10:00:00Z"))).toBe("2026-12-16");
  });
  it("subtracts days across months", () => {
    expect(minusDays("2026-12-16", 30)).toBe("2026-11-16");
    expect(minusDays("2026-01-05", 10)).toBe("2025-12-26");
  });
  it("flags stale verifications", () => {
    expect(isStale("2026-11-15", "2026-12-16", 30)).toBe(true);
    expect(isStale("2026-11-16", "2026-12-16", 30)).toBe(false);
  });
});

describe("formatRange", () => {
  it("formats ranges", () => {
    expect(formatRange(7, 13.6)).toBe("7.00 – 13.60");
    expect(formatRange(13.6, 13.6)).toBe("13.60");
    expect(formatRange(1, null)).toBe("1.00 en adelante");
  });
});

describe("applyHref", () => {
  it("builds the prefilled form link", () => {
    expect(applyHref({ entry_id: "kstuff-ng", firmware_min: 1, firmware_max: 14, source_url: "https://github.com/a/b/releases/tag/v1.06" })).toBe(
      "/admin/firmware?editar=kstuff-ng&min=1.00&max=14.00&fuente=https%3A%2F%2Fgithub.com%2Fa%2Fb%2Freleases%2Ftag%2Fv1.06#editar",
    );
    expect(applyHref({ entry_id: "x", firmware_min: null, firmware_max: null, source_url: "https://a.b" })).toContain("max=&");
  });
});

describe("detected radar helpers (SPEC017)", () => {
  const base: Detected = {
    repo_full_name: "Owner/Hen_Loader.js",
    name: "Hen_Loader.js",
    kind: "hen",
    firmware_min: 9,
    firmware_max: 10.01,
    source_url: "https://github.com/Owner/Hen_Loader.js/releases/tag/v1",
    published_at: "2026-12-01T00:00:00Z",
    firmware_source: "heuristic",
    document_id: "0f8fad5b-d9cb-469f-a165-70867728950e",
    origin: "release",
    kind_label: "HEN",
    kind_order: 2,
    latest_release_tag: "v1",
    latest_release_at: "2026-12-01T00:00:00Z",
    from_latest_release: true,
  };

  it("derives a kebab-case id from the repo name", () => {
    expect(entryIdFromRepo("EchoStretch/kstuff-ng")).toBe("kstuff-ng");
    expect(entryIdFromRepo("Owner/Hen_Loader.js")).toBe("hen-loader-js");
    expect(entryIdFromRepo("o/" + "a".repeat(70))).toHaveLength(60);
  });

  it("adds the owner when the id is already in the matrix", () => {
    expect(entryIdFromRepo("OwnerB/kstuff", ["kstuff"])).toBe("ownerb-kstuff");
    expect(new URL(confirmHref(base, ["hen-loader-js"]), "http://x").searchParams.get("nuevo")).toBe("owner-hen-loader-js");
  });

  it("reopens the new-entry form with what was typed, even if invalid", () => {
    const typed: Record<string, string> = { id: "Mal Id", name: "X", kind: "hen", repo_full_name: "o/r", firmware_min: "10.01", firmware_max: "9.00", state: "partial", verified_at: "2026-12-01", source_url: "https://a.b", notes: "línea & más" };
    const p = new URL(newEntryHref((n) => typed[n] ?? ""), "http://x").searchParams;
    expect(Object.fromEntries(p)).toEqual({ nuevo: "Mal Id", nombre: "X", tipo: "hen", repo: "o/r", min: "10.01", max: "9.00", estado: "partial", verificado: "2026-12-01", fuente: "https://a.b", notas: "línea & más" });
  });

  it("says what brings a dismissed proposal back", () => {
    expect(dismissalNote(true)).toMatch(/otra release/);
    expect(dismissalNote(false)).toMatch(/README/);
  });

  it("prefills the new-entry form from a detected row", () => {
    const url = new URL(confirmHref(base), "http://x");
    expect(url.pathname).toBe("/admin/firmware");
    expect(url.hash).toBe("#editar");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      nuevo: "hen-loader-js",
      nombre: "Hen_Loader.js",
      tipo: "hen",
      repo: "Owner/Hen_Loader.js",
      fuente: base.source_url,
      min: "9.00",
      max: "10.01",
    });
  });

  it("leaves the range out without one and points the source at the repo", () => {
    const p = new URL(confirmHref({ ...base, origin: "none", firmware_min: null, firmware_max: null, source_url: null, document_id: null }), "http://x").searchParams;
    expect(p.has("min")).toBe(false);
    expect(p.get("fuente")).toBe("https://github.com/Owner/Hen_Loader.js");
  });

  it("encodes the tag of the latest release", () => {
    expect(releaseHref("o/r", "v1/beta #2")).toBe("https://github.com/o/r/releases/tag/v1%2Fbeta%20%232");
  });

  it("sends an empty max for an open range", () => {
    expect(new URL(confirmHref({ ...base, firmware_max: null }), "http://x").searchParams.get("max")).toBe("");
  });
});

describe("a rejected edit", () => {
  const typed: Record<string, string> = { id: "kstuff", name: "kstuff", firmware_min: "8.50", firmware_max: "abc", repo_full_name: "" };
  const url = new URL(rejectedEditHref("kstuff", (name) => typed[name] ?? ""), "http://local");
  const query = Object.fromEntries(url.searchParams);
  it("comes back to its entry with what was typed, valid or not", () => {
    expect(query).toMatchObject({ editar: "kstuff", min: "8.50", max: "abc", repo: "" });
    expect(query).not.toHaveProperty("nuevo");
    expect(rejectedEditValues({ ...query, error: "Firmware máximo: no válido" })).toMatchObject({ firmware_min: "8.50", firmware_max: "abc", repo_full_name: "" });
  });
  it("is not read without the error nor from a link of a signal", () => {
    expect(rejectedEditValues(query)).toBeNull();
    expect(rejectedEditValues({ editar: "kstuff", min: "4.00", fuente: "https://x.test", error: "x" })).toBeNull();
  });
});
