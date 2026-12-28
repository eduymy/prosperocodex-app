import { describe, expect, it } from "vitest";

import { buildFilteredSearchArgs, parseSearchFilters, rawFiltersFromSearchParams } from "./search";

const NOW = new Date("2026-12-28T12:00:00.000Z");
const CH = "UC" + "a".repeat(22);

describe("parseSearchFilters", () => {
  it("no parameters equals today's behaviour", () => {
    const r = parseSearchFilters({}, NOW);
    expect(r.filters).toEqual({
      order: "relevancia", sources: [], since: null, publishedAfter: null,
      statuses: ["active", "warning"], repo: null, channel: null,
    });
    expect(r.applied).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(parseSearchFilters({ orden: "", fuente: [], estado: "  " }, NOW).warnings).toEqual([]);
  });

  it("orden", () => {
    expect(parseSearchFilters({ orden: "fecha" }, NOW).filters.order).toBe("fecha");
    expect(parseSearchFilters({ orden: "FECHA" }, NOW).filters.order).toBe("fecha");
    const bad = parseSearchFilters({ orden: "azar" }, NOW);
    expect(bad.filters.order).toBe("relevancia");
    expect(bad.warnings).toHaveLength(1);
  });

  it("fuente: repeated, comma-separated, deduped and in canonical order", () => {
    const a = parseSearchFilters({ fuente: ["video", "readme"] }, NOW);
    expect(a.filters.sources).toEqual(["readme", "video"]);
    expect(a.applied.map((f) => f.value)).toEqual(["readme", "video"]);
    const b = parseSearchFilters({ fuente: "release, transcripcion,release" }, NOW);
    expect(b.filters.sources).toEqual(["release", "transcripcion"]);
    expect(parseSearchFilters({ fuente: "manual" }, NOW).filters.sources).toEqual(["manual"]);
  });

  it("fuente: unknown values (including catalogo) are ignored with a warning", () => {
    const r = parseSearchFilters({ fuente: ["catalogo", "readme"] }, NOW);
    expect(r.filters.sources).toEqual(["readme"]);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toContain("catalogo");
  });

  it("desde with a fixed now", () => {
    expect(parseSearchFilters({ desde: "semana" }, NOW).filters.publishedAfter).toBe("2026-12-21T12:00:00.000Z");
    expect(parseSearchFilters({ desde: "mes" }, NOW).filters.publishedAfter).toBe("2026-11-28T12:00:00.000Z");
    expect(parseSearchFilters({ desde: "año" }, NOW).filters.publishedAfter).toBe("2025-12-28T12:00:00.000Z");
    const ano = parseSearchFilters({ desde: "ano" }, NOW);
    expect(ano.filters.since).toBe("año");
    expect(ano.applied).toEqual([{ type: "desde", value: "año", label: "Último año" }]);
    const bad = parseSearchFilters({ desde: "siglo" }, NOW);
    expect(bad.filters.publishedAfter).toBeNull();
    expect(bad.warnings).toHaveLength(1);
  });

  it("estado", () => {
    const r = parseSearchFilters({ estado: "activo" }, NOW);
    expect(r.filters.statuses).toEqual(["active"]);
    expect(r.applied[0]).toMatchObject({ type: "estado", value: "activo" });
    for (const v of ["deprecated", "obsoleto", "todos"]) {
      const x = parseSearchFilters({ estado: v }, NOW);
      expect(x.filters.statuses).toEqual(["active", "warning"]);
      expect(x.warnings).toHaveLength(1);
    }
  });

  it("repo", () => {
    expect(parseSearchFilters({ repo: "ps5-payload-dev/pacbrew-repo" }, NOW).filters.repo).toBe("ps5-payload-dev/pacbrew-repo");
    expect(parseSearchFilters({ repo: "a_b/c.d-e" }, NOW).filters.repo).toBe("a_b/c.d-e");
    for (const bad of ["solo", "a/b/c", "a b/c", "/c", "a/", "../x", "a/..", "a;drop/b"]) {
      const r = parseSearchFilters({ repo: bad }, NOW);
      expect(r.filters.repo, bad).toBeNull();
      expect(r.warnings, bad).toHaveLength(1);
    }
  });

  it("canal", () => {
    expect(parseSearchFilters({ canal: CH }, NOW).filters.channel).toBe(CH);
    for (const bad of ["UC123", "XX" + "a".repeat(22), "UC" + "a".repeat(23), "UC" + "a".repeat(21) + "!"]) {
      const r = parseSearchFilters({ canal: bad }, NOW);
      expect(r.filters.channel, bad).toBeNull();
      expect(r.warnings, bad).toHaveLength(1);
    }
  });

  it("combination: chips and warnings together, never throws", () => {
    const r = parseSearchFilters(
      { orden: "fecha", fuente: ["video", "x"], desde: "mes", estado: "activo", repo: "o/r", canal: "mal" },
      NOW,
    );
    expect(r.applied.map((f) => f.type)).toEqual(["fuente", "desde", "estado", "repo"]);
    expect(r.applied.every((f) => f.label !== "")).toBe(true);
    expect(r.warnings).toHaveLength(2);
    expect(r.filters.order).toBe("fecha");
  });

  it("reads repeated parameters from URLSearchParams", () => {
    const sp = new URLSearchParams("fuente=readme&fuente=video&orden=fecha&desde=semana");
    const r = parseSearchFilters(rawFiltersFromSearchParams(sp), NOW);
    expect(r.filters.sources).toEqual(["readme", "video"]);
    expect(r.filters.order).toBe("fecha");
    expect(r.filters.since).toBe("semana");
  });
});

describe("buildFilteredSearchArgs", () => {
  const params = { q: "kstuff", fw: 10.01, limit: 10 };
  it("maps no filters to nulls and the default statuses", () => {
    const { filters } = parseSearchFilters({}, NOW);
    expect(buildFilteredSearchArgs(params, filters, null)).toEqual({
      query_text: "kstuff", query_embedding: null, firmware: 10.01, result_limit: 10,
      source_kinds: null, published_after: null, statuses: ["active", "warning"], repo: null, channel: null,
    });
  });
  it("maps every filter", () => {
    const { filters } = parseSearchFilters(
      { fuente: "readme,video", desde: "semana", estado: "activo", repo: "o/r", canal: CH }, NOW,
    );
    expect(buildFilteredSearchArgs({ ...params, fw: null }, filters, [0.1])).toEqual({
      query_text: "kstuff", query_embedding: [0.1], firmware: null, result_limit: 10,
      source_kinds: ["readme", "video"], published_after: "2026-12-21T12:00:00.000Z",
      statuses: ["active"], repo: "o/r", channel: CH,
    });
  });
});
