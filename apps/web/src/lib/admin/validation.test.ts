import { describe, expect, it } from "vitest";
import {
  lines,
  normalizeTerm,
  text,
  parseAlertSettings,
  parseAlertSummary,
  parseAlertType,
  parseCatalog,
  parseCategory,
  parseCategoryForm,
  parseCategorySlug,
  parseChannelRequest,
  parseDiscoverySettings,
  parseDetectedDismissal,
  parseDetectedRestore,
  parseDismissal,
  parseFirmwareEntry,
  parseFirmwareInfo,
  parseIds,
  parseNewAlertType,
  parseReason,
  parseRepoIds,
  parseScoreSettings,
  parseSearchSettings,
  parseTextQuery,
  parseTopicGroup,
} from "./validation";

function form(values: Record<string, string | string[]>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) for (const item of [v].flat()) f.append(k, item);
  return f;
}

const SLUGS = ["hen", "exploit", "store"];

const err = (r: { ok: boolean; error?: string }) => (r.ok ? null : r.error);

describe("lines", () => {
  it("trims, drops empties and duplicates", () => {
    expect(lines(" a \n\nb\na\r\nc ")).toEqual(["a", "b", "c"]);
  });
});

describe("candidates", () => {
  it("validates category, reason and ids", () => {
    expect(parseCategory(form({ category: "hen" }), SLUGS)).toEqual({ ok: true, value: "hen" });
    expect(err(parseCategory(form({ category: "warez" }), SLUGS))).toMatch(/^Categoría/);
    // The list comes from the database: a new category is valid, a removed one is not.
    expect(parseCategory(form({ category: "store" }), SLUGS)).toEqual({ ok: true, value: "store" });
    expect(err(parseCategory(form({ category: "tools" }), SLUGS))).toMatch(/^Categoría/);
    expect(err(parseCategory(form({ category: "hen" }), []))).toMatch(/^Categoría/);
    expect(err(parseReason(form({ reason: "  " })))).toMatch(/^Motivo/);
    expect(err(parseIds(form({ id: "nope" })))).toMatch(/^Selección/);
    const id = "10000000-0000-0000-0000-000000000001";
    expect(parseIds(form({ id: [id, id] }))).toEqual({ ok: true, value: [id] });
  });
});

describe("repo suggestion ids", () => {
  it("needs at least one valid uuid and dedupes", () => {
    expect(err(parseRepoIds(form({})))).toMatch(/^Selección/);
    expect(err(parseRepoIds(form({ repo_id: ["nope", "1; drop"] })))).toMatch(/^Selección/);
    const id = "10000000-0000-0000-0000-000000000002";
    expect(parseRepoIds(form({ repo_id: [id, id, "x"] }))).toEqual({ ok: true, value: [id] });
  });
});

describe("categories admin form", () => {
  const ICONS = ["store", "wrench"];
  const base = { label: "Store", icon: "store", hue: "200", sort_order: "9", keywords: "Store, STORE\nshop,, ", enabled: "on" };

  it("normalizes a valid form", () => {
    expect(parseCategoryForm(form(base), ICONS)).toEqual({
      ok: true,
      value: { label: "Store", icon: "store", hue: 200, keywords: ["store", "shop"], sort_order: 9, enabled: true },
    });
    const off = parseCategoryForm(form({ ...base, enabled: "", keywords: "" }), ICONS);
    expect(off).toMatchObject({ ok: true, value: { keywords: [] } });
  });

  it("names the invalid field", () => {
    expect(err(parseCategoryForm(form({ ...base, label: " " }), ICONS))).toMatch(/^Etiqueta/);
    expect(err(parseCategoryForm(form({ ...base, icon: "skull" }), ICONS))).toMatch(/^Icono/);
    expect(err(parseCategoryForm(form({ ...base, hue: "360" }), ICONS))).toMatch(/^Tono/);
    expect(err(parseCategoryForm(form({ ...base, hue: "1.5" }), ICONS))).toMatch(/^Tono/);
    expect(err(parseCategoryForm(form({ ...base, sort_order: "x" }), ICONS))).toMatch(/^Orden/);
    expect(err(parseCategoryForm(form({ ...base, keywords: "a".repeat(41) }), ICONS))).toMatch(/^Palabras clave/);
  });

  it("validates the slug", () => {
    expect(parseCategorySlug(form({ slug: "mi-cat" }))).toEqual({ ok: true, value: "mi-cat" });
    expect(err(parseCategorySlug(form({ slug: "Mi Cat" })))).toMatch(/^Identificador/);
    expect(err(parseCategorySlug(form({ slug: "a".repeat(41) })))).toMatch(/^Identificador/);
  });
});

describe("discovery", () => {
  it("validates settings ranges", () => {
    const base = { max_age_days: "180", max_results_per_query: "100", min_stars: "10", summary_limit: "50", queue_min_stars: "50" };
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
    const r = parseAlertSettings(form(settings), SLUGS);
    expect(r.ok && r.value.ps5_terms).toEqual(["ps5", "playstation 5"]);
    expect(err(parseAlertSettings(form({ ...settings, youtube_max_results: "51" }), SLUGS))).toMatch(/^Vídeos por canal/);
    expect(err(parseAlertSettings(form({ ...settings, half_life_hours: "0" }), SLUGS))).toMatch(/^Vida media/);
    expect(err(parseAlertSettings(form({ ...settings, ps5_terms: "" }), SLUGS))).toMatch(/^Términos de PS5/);
    expect(err(parseAlertSettings(form({ ...settings, release_alert_categories: "warez" }), SLUGS))).toMatch(/^Categorías/);
    const withStore = parseAlertSettings(form({ ...settings, release_alert_categories: ["store", "store"] }), SLUGS);
    expect(withStore.ok && withStore.value.release_alert_categories).toEqual(["store"]);
    expect(err(parseAlertSettings(form({ ...settings, release_alert_categories: "tools" }), SLUGS))).toMatch(/^Categorías/);
  });

  const alertType = { label: "Aviso", icon: "bell", tone: "danger", priority: "2", weight: "1,6" };

  it("validates alert types", () => {
    expect(parseAlertType(form({ ...alertType, keywords: "Brick\nbrick", phrases: "Jailbreak Released\r\n\r\nexploit is public", enabled: "on" }))).toEqual({
      ok: true,
      value: {
        label: "Aviso",
        icon: "bell",
        tone: "danger",
        keywords: ["brick"],
        phrases: ["jailbreak released", "exploit is public"],
        priority: 2,
        weight: 1.6,
        enabled: true,
      },
    });
    expect(err(parseAlertType(form({ ...alertType, label: " " })))).toMatch(/^Nombre/);
    expect(err(parseAlertType(form({ ...alertType, label: "a".repeat(61) })))).toMatch(/^Nombre/);
    expect(err(parseAlertType(form({ ...alertType, icon: "skull" })))).toMatch(/^Icono/);
    expect(err(parseAlertType(form({ ...alertType, tone: "blue" })))).toMatch(/^Tono/);
    expect(err(parseAlertType(form({ ...alertType, priority: "0" })))).toMatch(/^Prioridad/);
    expect(err(parseAlertType(form({ ...alertType, priority: "1,5" })))).toMatch(/^Prioridad/);
    expect(err(parseAlertType(form({ ...alertType, weight: "0" })))).toMatch(/^Peso/);
  });

  it("takes the identifier of a new alert type from its name", () => {
    const r = parseNewAlertType(form({ ...alertType, label: "Trucos y guías", type: "other" }));
    expect(r.ok && r.value.type).toBe("trucos-y-guias");
    const bad = parseNewAlertType(form({ ...alertType, label: "¡!" }));
    expect(err(bad)).toMatch(/^Nombre/);
    expect(!bad.ok && bad.field).toBe("label");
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

describe("search settings", () => {
  const base = {
    decay_half_life_days: "180",
    decay_floor: "0,3",
    stale_warning_days: "180",
    max_chunks_per_doc: "2",
    chunk_max_tokens: "400",
    chunk_overlap_tokens: "60",
    llm_firmware_max_calls_per_run: "0",
    transcripts_enabled: "on",
    transcript_max_minutes_per_day: "120",
    transcript_max_video_minutes: "90",
    transcript_max_attempts: "3",
  };

  it("accepts valid values (also 0 firmware calls)", () => {
    const r = parseSearchSettings(form(base));
    expect(r.ok && [r.value.decay_floor, r.value.llm_firmware_max_calls_per_run]).toEqual([0.3, 0]);
  });

  it("reads the transcription switch and limits (SPEC008)", () => {
    const on = parseSearchSettings(form(base));
    expect(on.ok && on.value).toMatchObject({ transcripts_enabled: true, transcript_max_minutes_per_day: 120, transcript_max_attempts: 3 });
    const withoutSwitch: Record<string, string> = { ...base };
    delete withoutSwitch.transcripts_enabled;
    const off = parseSearchSettings(form(withoutSwitch));
    expect(off.ok && off.value.transcripts_enabled).toBe(false);
  });

  it("rejects transcription limits outside the CHECKs", () => {
    expect(err(parseSearchSettings(form({ ...base, transcript_max_minutes_per_day: "0" })))).toMatch(/^Minutos de vídeo al día/);
    expect(err(parseSearchSettings(form({ ...base, transcript_max_video_minutes: "0" })))).toMatch(/^Minutos máximos por vídeo/);
    expect(err(parseSearchSettings(form({ ...base, transcript_max_attempts: "0" })))).toMatch(/^Intentos por vídeo/);
    expect(err(parseSearchSettings(form({ ...base, transcript_max_attempts: "2,5" })))).toMatch(/^Intentos por vídeo/);
  });

  it("rejects an overlap not lower than the size", () => {
    expect(err(parseSearchSettings(form({ ...base, chunk_overlap_tokens: "400" })))).toMatch(/^Solape/);
  });

  it("names the wrong field", () => {
    expect(err(parseSearchSettings(form({ ...base, decay_half_life_days: "0" })))).toMatch(/^Vida media/);
    expect(err(parseSearchSettings(form({ ...base, decay_floor: "1.5" })))).toMatch(/^Suelo/);
    expect(err(parseSearchSettings(form({ ...base, max_chunks_per_doc: "0" })))).toMatch(/^Fragmentos por documento/);
    expect(err(parseSearchSettings(form({ ...base, llm_firmware_max_calls_per_run: "-1" })))).toMatch(/^Llamadas de firmware/);
  });
});

describe("firmware matrix", () => {
  const today = "2026-12-16";
  const KINDS = ["payload", "emuladores"];
  const base = {
    id: "kstuff-ng",
    name: "kstuff-ng",
    kind: "payload",
    repo_full_name: "EchoStretch/kstuff-ng",
    firmware_min: "1",
    firmware_max: "13.6",
    state: "works",
    source_url: "https://github.com/EchoStretch/kstuff-ng/releases/tag/v1.05",
    verified_at: "2026-12-16",
    notes: "",
  };

  it("accepts a valid entry and normalizes versions", () => {
    expect(parseFirmwareEntry(form(base), today, KINDS)).toEqual({
      ok: true,
      value: { ...base, firmware_min: 1, firmware_max: 13.6, notes: null },
    });
  });

  it("accepts an open range, no repo and notes", () => {
    const r = parseFirmwareEntry(form({ ...base, firmware_max: "", repo_full_name: "", notes: " hola " }), today, KINDS);
    expect(r).toMatchObject({ ok: true, value: { firmware_max: null, repo_full_name: null, notes: "hola" } });
  });

  it("accepts an empty minimum with a maximum, and any category", () => {
    const r = parseFirmwareEntry(form({ ...base, kind: "emuladores", firmware_min: "", firmware_max: "13.6" }), today, KINDS);
    expect(r).toMatchObject({ ok: true, value: { kind: "emuladores", firmware_min: null, firmware_max: 13.6 } });
  });

  it("needs at least one limit", () => {
    const r = parseFirmwareEntry(form({ ...base, firmware_min: "", firmware_max: "" }), today, KINDS);
    expect(err(r)).toBe("Firmware: indica al menos el mínimo o el máximo");
  });

  it("rejects each invalid field naming it", () => {
    const e = (over: Record<string, string>) => err(parseFirmwareEntry(form({ ...base, ...over }), today, KINDS));
    expect(e({ id: "Bad Id" })).toMatch(/^Identificador/);
    expect(e({ name: " " })).toMatch(/^Nombre/);
    expect(e({ kind: "game" })).toMatch(/^Tipo/);
    expect(e({ repo_full_name: "no-slash" })).toMatch(/^Repositorio/);
    expect(e({ firmware_min: "abc" })).toMatch(/^Firmware mínimo/);
    expect(e({ firmware_max: "13.600" })).toMatch(/^Firmware máximo/);
    expect(e({ firmware_min: "14", firmware_max: "13.6" })).toMatch(/^Firmware: el mínimo/);
    expect(e({ state: "ok" })).toMatch(/^Estado/);
    // SPEC028 / D10: the database still admits "patched", the panel no longer saves it.
    expect(e({ state: "patched" })).toBe("Estado: elige funciona o por confirmar");
    expect(e({ state: "partial" })).toBeNull();
    expect(e({ source_url: "http://example.com" })).toMatch(/^Fuente: debe empezar por https/);
    expect(e({ source_url: "nope" })).toMatch(/^Fuente: no es una URL/);
    expect(e({ verified_at: "2026-12-17" })).toMatch(/^Fecha de verificación: no puede ser futura/);
    expect(e({ verified_at: "2026-02-31" })).toMatch(/^Fecha de verificación: fecha no válida/);
    expect(e({ verified_at: "16/12/2026" })).toMatch(/^Fecha de verificación/);
  });

  it("validates the latest firmware form", () => {
    const info = { latest_firmware: "14.4", latest_source_url: "https://example.com/x", latest_verified_at: "2026-12-16", stale_after_days: "30" };
    expect(parseFirmwareInfo(form(info), today)).toEqual({
      ok: true,
      value: { latest_firmware: 14.4, latest_source_url: "https://example.com/x", latest_verified_at: "2026-12-16", stale_after_days: 30 },
    });
    expect(err(parseFirmwareInfo(form({ ...info, latest_firmware: "x" }), today))).toMatch(/^Último firmware/);
    expect(err(parseFirmwareInfo(form({ ...info, latest_source_url: "ftp://x" }), today))).toMatch(/^Fuente/);
    expect(err(parseFirmwareInfo(form({ ...info, latest_verified_at: "2027-01-01" }), today))).toMatch(/^Fecha de verificación/);
    expect(err(parseFirmwareInfo(form({ ...info, stale_after_days: "0" }), today))).toMatch(/^Días hasta/);
  });

  it("validates a dismissal", () => {
    const d = { entry_id: "kstuff-ng", source_url: "https://github.com/a/b/releases/tag/v1", reason: " falso positivo " };
    expect(parseDismissal(form(d))).toEqual({ ok: true, value: { ...d, reason: "falso positivo" } });
    expect(err(parseDismissal(form({ ...d, reason: "" })))).toMatch(/^Motivo/);
    expect(err(parseDismissal(form({ ...d, reason: "x".repeat(301) })))).toMatch(/^Motivo/);
    expect(err(parseDismissal(form({ ...d, source_url: "x" })))).toMatch(/^Fuente/);
  });
});

describe("detected dismissal (SPEC017)", () => {
  const doc = "0f8fad5b-d9cb-469f-a165-70867728950e";
  const d = { repo_full_name: "ownr/Repo.js", document_id: doc, reason: " falso positivo " };

  it("accepts a release or a repo without range", () => {
    expect(parseDetectedDismissal(form(d))).toEqual({ ok: true, value: { ...d, reason: "falso positivo" } });
    expect(parseDetectedDismissal(form({ ...d, document_id: "" }))).toMatchObject({ ok: true, value: { document_id: null } });
  });

  it("identifies what to restore without a reason (SPEC020)", () => {
    expect(parseDetectedRestore(form({ repo_full_name: d.repo_full_name, document_id: doc }))).toEqual({
      ok: true,
      value: { repo_full_name: d.repo_full_name, document_id: doc },
    });
    expect(parseDetectedRestore(form({ repo_full_name: d.repo_full_name, document_id: "" }))).toMatchObject({ value: { document_id: null } });
    expect(err(parseDetectedRestore(form({ repo_full_name: "nope", document_id: "" })))).toMatch(/^Repositorio/);
    expect(err(parseDetectedRestore(form({ repo_full_name: d.repo_full_name, document_id: "x" })))).toMatch(/^Documento/);
  });

  it("names the invalid field", () => {
    expect(err(parseDetectedDismissal(form({ ...d, reason: " " })))).toMatch(/^Motivo/);
    expect(err(parseDetectedDismissal(form({ ...d, reason: "x".repeat(301) })))).toMatch(/^Motivo/);
    expect(err(parseDetectedDismissal(form({ ...d, repo_full_name: "nope" })))).toMatch(/^Repositorio/);
    expect(err(parseDetectedDismissal(form({ ...d, document_id: "x" })))).toMatch(/^Documento/);
  });
});

describe("text", () => {
  it("counts a line break as one character, like maxLength", () => {
    const typed = `${"a".repeat(994)}\n\n\n\n\nb`;
    expect(typed).toHaveLength(1000);
    expect(text(form({ notes: typed.replace(/\n/g, "\r\n") }), "notes")).toBe(typed);
  });
});

describe("discovery: queue settings (SPEC030)", () => {
  const parse = (values: Record<string, string>) => {
    const form = new FormData();
    const all = { max_age_days: "1", max_results_per_query: "1", min_stars: "10", summary_limit: "1", queue_min_stars: "50", sensitive_terms: "", lure_phrases: "", ...values };
    for (const [name, value] of Object.entries(all)) form.set(name, value);
    return parseDiscoverySettings(form);
  };

  it("accepts empty lists and takes one term per line, in lower case", () => {
    expect(parse({})).toMatchObject({ ok: true, value: { queue_min_stars: 50, sensitive_terms: [], lure_phrases: [] } });
    expect(parse({ sensitive_terms: "Store\r\n real debrid \r\nstore" })).toMatchObject({ ok: true, value: { sensitive_terms: ["store", "real debrid"] } });
  });

  it("limits the minimum to 0–100000", () => {
    expect(parse({ queue_min_stars: "0" })).toMatchObject({ ok: true });
    for (const bad of ["-1", "100001", "x"]) {
      expect(parse({ queue_min_stars: bad })).toMatchObject({ ok: false, field: "queue_min_stars" });
    }
  });

  it("rejects what the database rejects: short once normalized, too long or too many", () => {
    for (const term of ["ab", "!!!", "a-!", "x".repeat(101)]) {
      expect(parse({ lure_phrases: term })).toMatchObject({ ok: false, field: "lure_phrases" });
    }
    expect(parse({ sensitive_terms: Array.from({ length: 101 }, (_, i) => `term ${i}`).join("\n") })).toMatchObject({ ok: false, field: "sensitive_terms" });
    expect(normalizeTerm("  Tíenda--Ñandú ")).toBe("tienda nandu");
  });
});

describe("alert summary (SPEC035)", () => {
  const parse = (values: Record<string, string>) => parseAlertSummary(form({ kind: "repo", subject_key: "owner/tool", ...values }));

  it("accepts one sentence, trimmed, up to 140 characters", () => {
    expect(parse({ summary: "  Herramienta para montar juegos. " })).toEqual({
      ok: true,
      value: { kind: "repo", subjectKey: "owner/tool", text: "Herramienta para montar juegos." },
    });
    expect(parse({ summary: "a".repeat(140) }).ok).toBe(true);
    // Characters, as the database counts them: an emoji is one.
    expect(parse({ summary: `${"a".repeat(139)}🎮` }).ok).toBe(true);
    expect(parse({ summary: "Cargador para kstuff y Node.js." }).ok).toBe(true);
  });

  it("goes back to the automatic one with op=auto, whatever the field holds", () => {
    expect(parse({ op: "auto", summary: "a".repeat(200) })).toEqual({ ok: true, value: { kind: "repo", subjectKey: "owner/tool", text: null } });
  });

  it("rejects an empty text and says how to remove it", () => {
    expect(err(parse({ summary: "   " }))).toMatch(/^Descripción:.*Volver a la automática/);
    expect(err(parse({}))).toMatch(/^Descripción:/);
  });

  it("rejects more than one line, more than 140 characters, links and HTML", () => {
    expect(err(parse({ summary: "Una\r\nDos" }))).toMatch(/^Descripción:.*una sola línea/);
    expect(err(parse({ summary: "Una\tDos" }))).toMatch(/una sola línea/);
    expect(err(parse({ summary: "a".repeat(141) }))).toMatch(/^Descripción:.*140/);
    for (const summary of ["Mira https://example.org/x", "Mira www.example.es", "Guía en github.com/a/b"]) {
      expect(err(parse({ summary })), summary).toMatch(/^Descripción:.*enlaces/);
    }
    for (const summary of ["Con <b>negrita</b>", "Uno &amp; dos"]) expect(err(parse({ summary })), summary).toMatch(/^Descripción:.*HTML/);
  });

  it("rejects a kind or a key that cannot be", () => {
    expect(err(parse({ kind: "radar", summary: "x" }))).toMatch(/^Alerta:/);
    expect(err(parse({ subject_key: " ", summary: "x" }))).toMatch(/^Alerta:/);
  });
});
