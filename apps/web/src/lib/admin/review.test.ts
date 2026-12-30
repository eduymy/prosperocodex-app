import { describe, expect, it } from "vitest";
import {
  fetchAll,
  isOwnRecentDecision,
  UNDO_WINDOW_MS,
  isUnknownReviewPath,
  nextQueue,
  parseReviewParams,
  parseUndo,
  parseUndoForm,
  queueErrorField,
  reviewDoneUrl,
  reviewErrorUrl,
  reviewUndoneUrl,
  reviewView,
  skipHref,
  sortDetected,
  undoFields,
  type Undo,
} from "./review";

const ID = "3f2b1c9e-1111-4222-8333-444455556666";
const params = (url: string) => Object.fromEntries(new URL(url, "http://local").searchParams);

describe("isUnknownReviewPath", () => {
  it("accepts the five queues and ignores other paths", () => {
    for (const p of ["candidatos", "detectado", "senales", "sin-rango", "desfasadas", "candidatos/"]) {
      expect(isUnknownReviewPath(`/admin/revisar/${p}`)).toBe(false);
    }
    expect(isUnknownReviewPath("/admin/repos")).toBe(false);
  });
  it("accepts the list of SPEC029", () => {
    expect(isUnknownReviewPath("/admin/revisar/sin-soporte")).toBe(false);
    expect(reviewDoneUrl("sin-soporte", "/admin/revisar/sin-soporte", { ok: "x" })).toMatch(/^\/admin\/revisar\/sin-soporte\?/);
  });
  it("rejects anything else", () => {
    for (const p of ["nada", "Candidatos", "candidatos/x", "%E0%A4%A", "__proto__"]) {
      expect(isUnknownReviewPath(`/admin/revisar/${p}`)).toBe(true);
    }
  });
});

describe("parseReviewParams", () => {
  it("is the start of the queue without params, and does not move focus", () => {
    expect(parseReviewParams({})).toEqual({ pos: 0, item: null, done: 0, from: 0, ok: null, error: null, undo: null, fixEntry: null, moveFocus: false });
  });
  it("ignores manipulated values", () => {
    const p = parseReviewParams({ pos: "-1", item: "a\u0000b", hechos: "1e9", corregir: "../x", deshacer: "candidate", u_id: "1;drop", ok: "x" });
    expect(p).toMatchObject({ pos: 0, item: null, done: 0, undo: null, fixEntry: null, moveFocus: true });
  });
  it("only offers undo together with a notice", () => {
    expect(parseReviewParams({ deshacer: "candidate", u_id: ID }).undo).toBeNull();
    expect(parseReviewParams({ deshacer: "candidate", u_id: ID, ok: "Hecho" }).undo).toEqual({ kind: "candidate", id: ID });
  });
  it("cuts long messages", () => {
    expect(parseReviewParams({ error: "x".repeat(500) }).error).toHaveLength(300);
  });
});

describe("undo", () => {
  const all: Undo[] = [
    { kind: "candidate", id: ID },
    { kind: "detected-entry", entryId: "kstuff-ng", repo: "owner/kstuff" },
    { kind: "detected-dismissal", repo: "owner/repo", documentId: ID },
    { kind: "detected-dismissal", repo: "owner/repo", documentId: null },
    { kind: "signal-dismissal", entryId: "kstuff-ng", sourceUrl: "https://github.com/o/r/releases/tag/v1?a=1&b=2" },
  ];
  it("round-trips every kind through its fields", () => {
    for (const undo of all) {
      const form = new FormData();
      for (const [name, value] of undoFields(undo)) form.set(name, value);
      expect(parseUndoForm(form)).toEqual(undo);
    }
  });
  it("rejects malformed identifiers", () => {
    const bad: Record<string, string>[] = [
      { deshacer: "other", u_id: ID },
      { deshacer: "detected-entry", u_id: "Bad Id", u_repo: "a/b" },
      { deshacer: "detected-dismissal", u_repo: "a/b", u_doc: "1" },
      { deshacer: "detected-dismissal", u_repo: "nope" },
      { deshacer: "signal-dismissal", u_id: "a", u_url: "javascript:alert(1)" },
    ];
    for (const fields of bad) expect(parseUndo((n) => fields[n] ?? null)).toBeNull();
  });
});

describe("reviewView", () => {
  const keys = ["a", "b", "c"];
  it("shows the item at the position", () => {
    expect(reviewView(keys, { pos: 1, item: null })).toEqual({ index: 1, missing: false, remaining: 3, skipped: 1, from: 0 });
  });
  it("follows the requested item even if it moved", () => {
    expect(reviewView(keys, { pos: 0, item: "c" })).toMatchObject({ index: 2, missing: false });
  });
  it("says when the requested item is gone and goes on", () => {
    expect(reviewView(keys, { pos: 1, item: "z" })).toMatchObject({ index: 1, missing: true });
  });
  it("is the summary past the end or with nothing pending", () => {
    expect(reviewView(keys, { pos: 9, item: null })).toEqual({ index: null, missing: false, remaining: 3, skipped: 3, from: 0 });
    expect(reviewView([], { pos: 0, item: null })).toEqual({ index: null, missing: false, remaining: 0, skipped: 0, from: 0 });
  });
});

describe("an item opened directly", () => {
  const keys = ["a", "b", "c", "d"];
  it("has skipped nothing, before and after deciding it", () => {
    expect(reviewView(keys, { pos: 0, item: "c" })).toMatchObject({ index: 2, skipped: 0, from: 2 });
    const done = reviewDoneUrl("candidatos", "/admin/revisar/candidatos?pos=2&item=c&desde=2", { ok: "Aprobado." });
    expect(params(done)).toMatchObject({ pos: "2", desde: "2" });
    expect(reviewView(["a", "b", "d"], { pos: 2, item: null, from: 2 })).toMatchObject({ index: 2, skipped: 0 });
  });
  it("counts only what is skipped from there", () => {
    const next = skipHref("candidatos", keys, 2, 0, 2);
    expect(params(next)).toEqual({ pos: "3", item: "d", desde: "2" });
    expect(reviewView(keys, { pos: 3, item: "d", from: 2 })).toMatchObject({ skipped: 1 });
    expect(params(reviewErrorUrl("candidatos", next, "No."))).toMatchObject({ desde: "2" });
    expect(params(reviewUndoneUrl("candidatos", next, { ok: "Deshecho.", item: "d" }))).toMatchObject({ desde: "2" });
  });
  it("skipped nothing either when it was the last one", () => {
    expect(reviewView(["a", "b", "c"], { pos: 3, item: null, from: 3 })).toMatchObject({ index: null, skipped: 0, remaining: 3 });
  });
});

describe("links of the queue", () => {
  it("skips to the next item, keeping the count of decisions", () => {
    expect(params(skipHref("candidatos", ["a", "b"], 0, 2))).toEqual({ pos: "1", item: "b", hechos: "2" });
    expect(params(skipHref("candidatos", ["a", "b"], 1, 0))).toEqual({ pos: "2" });
  });
  it("keeps the position and drops the item after a decision", () => {
    const url = reviewDoneUrl("candidatos", "/admin/revisar/candidatos?pos=2&item=a&hechos=1", { ok: "Aprobado.", undo: { kind: "candidate", id: ID } });
    expect(url.startsWith("/admin/revisar/candidatos?")).toBe(true);
    expect(params(url)).toEqual({ pos: "2", hechos: "2", ok: "Aprobado.", deshacer: "candidate", u_id: ID });
  });
  it("links the entry to correct", () => {
    expect(params(reviewDoneUrl("senales", "", { ok: "Aplicada.", fixEntry: "etahen" }))).toMatchObject({ corregir: "etahen" });
  });
  it("stays on the item after an error", () => {
    expect(params(reviewErrorUrl("senales", "/admin/revisar/senales?pos=1&item=k", "No."))).toEqual({ pos: "1", item: "k", error: "No." });
  });
  it("goes back to the restored item", () => {
    expect(params(reviewUndoneUrl("candidatos", "/x?pos=1&hechos=3", { ok: "Deshecho.", item: ID }))).toEqual({
      pos: "1",
      item: ID,
      hechos: "2",
      ok: "Deshecho.",
    });
  });
  it("never leaves the panel, whatever return_to says", () => {
    expect(reviewErrorUrl("detectado", "https://evil.test/a?pos=1&next=x", "e").startsWith("/admin/revisar/detectado?pos=1&error=e")).toBe(true);
    expect(reviewErrorUrl("detectado", "http://[", "e")).toBe("/admin/revisar/detectado?pos=0&error=e");
  });
});

describe("nextQueue", () => {
  it("takes the following queue with pending items, wrapping around", () => {
    expect(nextQueue("candidatos", { detectado: 0, senales: 2, desfasadas: 1 })).toBe("senales");
    expect(nextQueue("desfasadas", { candidatos: 1 })).toBe("candidatos");
  });
  it("is null when only the current one has something or counts failed", () => {
    expect(nextQueue("candidatos", { candidatos: 4, senales: null })).toBeNull();
  });
});

describe("sortDetected", () => {
  it("orders by category, newest source and name", () => {
    const order = { exploit: 1, hen: 2, payload: 3 };
    const row = (repo_full_name: string, kind: keyof typeof order, published_at: string | null) => ({ repo_full_name, kind, kind_order: order[kind], published_at });
    const rows = [row("p/a", "payload", "2026-12-01"), row("h/b", "hen", null), row("h/a", "hen", null), row("e/a", "exploit", "2026-01-01"), row("h/c", "hen", "2026-02-01")];
    expect(sortDetected(rows).map((r) => r.repo_full_name)).toEqual(["e/a", "h/c", "h/a", "h/b", "p/a"]);
  });
});

describe("fetchAll", () => {
  it("pages until a short page", async () => {
    const all = [1, 2, 3, 4, 5];
    expect(await fetchAll((from, to) => Promise.resolve({ data: all.slice(from, to + 1), error: null }), 2)).toEqual(all);
  });
  it("throws on a database error", async () => {
    await expect(fetchAll(() => Promise.resolve({ data: null, error: { message: "boom" } }))).rejects.toThrow("boom");
  });
});

describe("isOwnRecentDecision", () => {
  const at = "2026-12-28T10:00:00+00:00";
  const context = { userId: "u1", now: Date.parse(at) + 1000 };
  it("accepts only this user's decisions of the last hour", () => {
    expect(isOwnRecentDecision({ by: "u1", at }, context)).toBe(true);
    expect(isOwnRecentDecision({ by: "u2", at }, context)).toBe(false);
    expect(isOwnRecentDecision({ by: null, at }, context)).toBe(false);
    expect(isOwnRecentDecision({ by: "u1", at: null }, context)).toBe(false);
    expect(isOwnRecentDecision({ by: "u1", at }, { ...context, now: Date.parse(at) + UNDO_WINDOW_MS + 1 })).toBe(false);
  });
});

describe("queueErrorField", () => {
  it("names the control an error is about", () => {
    expect(queueErrorField("Otro motivo: máximo 300 caracteres.")).toBe("reason_other");
    expect(queueErrorField("Motivo: es obligatorio al descartar")).toBe("reason");
    expect(queueErrorField("Firmware mínimo: no es una versión válida")).toBe("firmware_min");
    expect(queueErrorField("Firmware máximo: no es una versión válida")).toBe("firmware_max");
    expect(queueErrorField("Firmware: el mínimo (9.00) no puede ser mayor")).toBe("firmware_min");
    expect(queueErrorField("Identificador: ya existe una entrada")).toBe("id");
    expect(queueErrorField("Ya no está pendiente: otro cambio lo ha resuelto.")).toBeUndefined();
  });
});
