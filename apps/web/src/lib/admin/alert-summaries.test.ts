import { describe, expect, it } from "vitest";
import { currentSummary, summariesByAlert } from "./alert-summaries";

const alert = (dedupe_key: string, subject_kind: string | null, subject_key: string | null) => ({ dedupe_key, subject_kind, subject_key });
const row = (kind: string, subject_key: string, ai_text: string | null, manual_text: string | null) => ({ kind, subject_key, ai_text, manual_text });

describe("summariesByAlert", () => {
  const rows = [row("repo", "owner/tool", "Automática del repo.", null), row("video", "abc", "Del vídeo.", "A mano.")];

  it("crosses each alert with the sentence of its subject", () => {
    const map = summariesByAlert([alert("a", "repo", "owner/tool"), alert("b", "video", "abc")], rows);
    expect(map.get("a")).toEqual({ kind: "repo", subjectKey: "owner/tool", manual: null, ai: "Automática del repo.", shared: 1 });
    expect(map.get("b")).toMatchObject({ manual: "A mano.", ai: "Del vídeo." });
  });

  it("keeps an alert whose subject has no sentence yet, and leaves out those without subject", () => {
    const map = summariesByAlert([alert("a", "app", "store:x"), alert("radar", null, null)], rows);
    expect(map.get("a")).toEqual({ kind: "app", subjectKey: "store:x", manual: null, ai: null, shared: 1 });
    expect(map.has("radar")).toBe(false);
  });

  it("does not mix the same key of two kinds", () => {
    expect(summariesByAlert([alert("a", "app", "abc")], rows).get("a")).toMatchObject({ manual: null, ai: null, shared: 1 });
  });

  it("counts the alerts that share the sentence, each one once", () => {
    const releases = [alert("v1", "repo", "owner/tool"), alert("v2", "repo", "owner/tool"), alert("v2", "repo", "owner/tool"), alert("v", "video", "abc")];
    const map = summariesByAlert(releases, rows);
    expect(map.get("v1")?.shared).toBe(2);
    expect(map.get("v2")?.shared).toBe(2);
    expect(map.get("v")?.shared).toBe(1);
  });
});

describe("currentSummary", () => {
  it("prefers the one written by hand, then the automatic one", () => {
    expect(currentSummary({ manual: "Mía.", ai: "IA." })).toEqual({ text: "Mía.", origin: "Escrita a mano" });
    expect(currentSummary({ manual: null, ai: "IA." })).toEqual({ text: "IA.", origin: "Automática" });
    expect(currentSummary({ manual: null, ai: null })).toBeNull();
  });
});
