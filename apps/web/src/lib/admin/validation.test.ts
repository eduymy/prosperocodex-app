import { describe, expect, it } from "vitest";
import {
  lines,
  parseAlertSettings,
  parseAlertType,
  parseCatalog,
  parseCategory,
  parseChannelRequest,
  parseDiscoverySettings,
  parseIds,
  parseReason,
  parseScoreSettings,
  parseTextQuery,
  parseTopicGroup,
} from "./validation";

function form(values: Record<string, string | string[]>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) for (const item of [v].flat()) f.append(k, item);
  return f;
}

const err = (r: { ok: boolean; error?: string }) => (r.ok ? null : r.error);

describe("lines", () => {
  it("trims, drops empties and duplicates", () => {
    expect(lines(" a \n\nb\na\r\nc ")).toEqual(["a", "b", "c"]);
  });
});

describe("candidates", () => {
  it("validates category, reason and ids", () => {
    expect(parseCategory(form({ category: "hen" }))).toEqual({ ok: true, value: "hen" });
    expect(err(parseCategory(form({ category: "warez" })))).toMatch(/^Categoría/);
    expect(err(parseReason(form({ reason: "  " })))).toMatch(/^Motivo/);
    expect(err(parseIds(form({ id: "nope" })))).toMatch(/^Selección/);
    const id = "10000000-0000-0000-0000-000000000001";
    expect(parseIds(form({ id: [id, id] }))).toEqual({ ok: true, value: [id] });
  });
});

describe("discovery", () => {
  it("validates settings ranges", () => {
    const base = { max_age_days: "180", max_results_per_query: "100", min_stars: "10", summary_limit: "50" };
    expect(parseDiscoverySettings(form(base)).ok).toBe(true);
    expect(err(parseDiscoverySettings(form({ ...base, max_results_per_query: "2000" })))).toMatch(/^Resultados por búsqueda/);
    expect(err(parseDiscoverySettings(form({ ...base, min_stars: "x" })))).toMatch(/^Estrellas mínimas/);
  });

  it("validates topic groups", () => {
    expect(parseTopicGroup(form({ name: "hen", topics: "EtaHEN, homebrew+ps5\nkstuff", enabled: "on" }))).toEqual({
      ok: true,
      value: { name: "hen", sensitive: false, topics: ["etahen", "homebrew+ps5", "kstuff"], enabled: true },
    });
    expect(err(parseTopicGroup(form({ name: "Bad Name", topics: "ps5" })))).toMatch(/^Nombre/);
    expect(err(parseTopicGroup(form({ name: "x", topics: "" })))).toMatch(/^Topics: añade/);
    expect(err(parseTopicGroup(form({ name: "x", topics: "ps5 a.b" })))).toMatch(/a\.b/);
    expect(err(parseTextQuery(form({ query: "x" })))).toMatch(/^Búsqueda/);
  });
});

describe("alerts", () => {
  const settings = {
    alert_ttl_days: "7",
    half_life_hours: "48",
    first_run_days: "14",
    youtube_max_results: "10",
    release_alert_categories: ["exploit", "hen"],
    ps5_terms: "PS5\nplaystation 5",
    other_platform_terms: "ps4",
  };

  it("validates settings", () => {
    const r = parseAlertSettings(form(settings));
    expect(r.ok && r.value.ps5_terms).toEqual(["ps5", "playstation 5"]);
    expect(err(parseAlertSettings(form({ ...settings, youtube_max_results: "51" })))).toMatch(/^Vídeos por canal/);
    expect(err(parseAlertSettings(form({ ...settings, half_life_hours: "0" })))).toMatch(/^Vida media/);
    expect(err(parseAlertSettings(form({ ...settings, ps5_terms: "" })))).toMatch(/^Términos de PS5/);
    expect(err(parseAlertSettings(form({ ...settings, release_alert_categories: "warez" })))).toMatch(/^Categorías/);
  });

  it("validates alert types", () => {
    expect(parseAlertType(form({ label: "Aviso", weight: "1,6", keywords: "Brick\nbrick", enabled: "on" }))).toEqual({
      ok: true,
      value: { label: "Aviso", weight: 1.6, keywords: ["brick"], enabled: true },
    });
    expect(err(parseAlertType(form({ label: "Aviso", weight: "0" })))).toMatch(/^Peso/);
  });

  it("validates channel requests", () => {
    expect(parseChannelRequest(form({ handle: "newchan", name: "New", review_note: "ok" }))).toEqual({
      ok: true,
      value: { handle: "@newchan", name: "New", review_note: "ok" },
    });
    expect(err(parseChannelRequest(form({ handle: "@a b", name: "x", review_note: "ok" })))).toMatch(/^Handle/);
    expect(err(parseChannelRequest(form({ handle: "@chan", name: "x", review_note: "" })))).toMatch(/^Motivo de admisión/);
  });

  it("validates catalogs (only GitHub repos and relative paths)", () => {
    const base = { id: "store", kind: "prosperostore", name: "Store", repo: "https://github.com/a/b/", path: "/apps/", review_note: "ok" };
    const r = parseCatalog(form(base));
    expect(r.ok && [r.value.repo, r.value.path]).toEqual(["a/b", "apps"]);
    expect(err(parseCatalog(form({ ...base, repo: "https://mega.nz/x" })))).toMatch(/^Repositorio/);
    expect(err(parseCatalog(form({ ...base, path: "apps/../x" })))).toMatch(/^Ruta/);
    expect(err(parseCatalog(form({ ...base, kind: "x" })))).toMatch(/^Tipo/);
  });
});

describe("ranking", () => {
  const base = { w_stars: "0.3", w_commits: "0,4", w_recency: "0.3", recency_half_life_days: "30", fallback_factor: "0.5", trend_window_days: "7" };

  it("accepts weights that add up to 1", () => {
    expect(parseScoreSettings(form(base)).ok).toBe(true);
  });

  it("rejects weights that do not add up to 1", () => {
    expect(err(parseScoreSettings(form({ ...base, w_recency: "0.4" })))).toBe("Pesos: deben sumar 1 (ahora suman 1,1)");
  });

  it("names the wrong field", () => {
    expect(err(parseScoreSettings(form({ ...base, fallback_factor: "2" })))).toMatch(/^Factor sin releases/);
  });
});
