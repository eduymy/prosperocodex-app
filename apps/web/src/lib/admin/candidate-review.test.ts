import { describe, expect, it } from "vitest";
import { decisionBlocker, IGNORE_REASONS, OTHER_REASON, parseIgnoreChoice } from "./candidate-review";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

describe("parseIgnoreChoice", () => {
  it("takes a frequent reason as written, ignoring the other field", () => {
    for (const reason of IGNORE_REASONS) {
      expect(parseIgnoreChoice(form({ reason_choice: reason, reason_other: "resto" }))).toEqual({ ok: true, value: reason });
    }
  });
  it("takes the trimmed text with «Otro»", () => {
    expect(parseIgnoreChoice(form({ reason_choice: OTHER_REASON, reason_other: "  Es un tutorial  " }))).toEqual({ ok: true, value: "Es un tutorial" });
  });
  it("rejects an empty or too long «Otro», naming the field", () => {
    for (const other of ["", "   ", "x".repeat(301)]) {
      const r = parseIgnoreChoice(form({ reason_choice: OTHER_REASON, reason_other: other }));
      expect(r.ok ? "" : r.error).toMatch(/^Otro motivo/);
    }
  });
  it("requires a reason from the list", () => {
    for (const fields of [{}, { reason_choice: "inventado" }, { reason_other: "sin marcar Otro" }] as Record<string, string>[]) {
      const r = parseIgnoreChoice(form(fields));
      expect(r.ok ? "" : r.error).toMatch(/^Motivo/);
    }
  });
});

describe("decisionBlocker", () => {
  it("only lets a pending candidate be decided", () => {
    expect(decisionBlocker({ state: "pending" })).toBeNull();
    expect(decisionBlocker({ state: "approved" })).toContain("ya estaba aprobado");
    expect(decisionBlocker({ state: "ignored" })).toContain("ya estaba ignorado");
    expect(decisionBlocker({ state: "held" })).toContain("en espera");
    expect(decisionBlocker(null)).toContain("ya no existe");
  });
});
