import { describe, expect, it } from "vitest";
import { pacificDay, percentOf, reasonLabel, summarizeTranscripts, usageOf, type TranscriptRow, transcriptHeadline } from "./transcripts";

const row = (video_id: string, status: string, reason: string | null, updated_at: string): TranscriptRow => ({
  video_id,
  status,
  reason,
  attempts: 1,
  updated_at,
  title: null,
  source_url: null,
});

describe("summarizeTranscripts", () => {
  it("is empty without rows", () => {
    const s = summarizeTranscripts([]);
    expect(s.total).toBe(0);
    expect(s.counts).toEqual({ done: 0, pending: 0, skipped: 0, failed: 0 });
    expect(s.reasons).toEqual([]);
    expect(s.recent).toEqual([]);
  });

  it("counts by status and groups reasons, most frequent first", () => {
    const s = summarizeTranscripts([
      row("a", "done", null, "2026-12-01T00:00:00Z"),
      row("b", "pending", null, "2026-12-01T00:00:00Z"),
      row("c", "skipped", "too_long", "2026-12-02T00:00:00Z"),
      row("d", "failed", "low_coverage", "2026-12-03T00:00:00Z"),
      row("e", "failed", "low_coverage", "2026-12-04T00:00:00Z"),
      row("f", "weird", null, "2026-12-04T00:00:00Z"),
    ]);
    expect(s.counts).toEqual({ done: 1, pending: 1, skipped: 1, failed: 2 });
    expect(s.total).toBe(5);
    expect(s.reasons.map((r) => [r.status, r.reason, r.count])).toEqual([
      ["failed", "low_coverage", 2],
      ["skipped", "too_long", 1],
    ]);
  });

  it("lists the latest skipped or failed cases first, limited", () => {
    const rows = [1, 2, 3, 4].map((n) => row(`v${n}`, "failed", "empty", `2026-12-0${n}T00:00:00Z`));
    rows.push(row("ok", "done", null, "2026-12-09T00:00:00Z"));
    expect(summarizeTranscripts(rows, 2).recent.map((r) => r.video_id)).toEqual(["v4", "v3"]);
  });
});

describe("reasonLabel", () => {
  it("translates known reasons and keeps unknown ones", () => {
    expect(reasonLabel("too_long")).toMatch(/largo/);
    expect(reasonLabel("new_reason")).toBe("new_reason");
    expect(reasonLabel(null)).toBe("Sin motivo registrado");
  });
});

describe("pacificDay", () => {
  it("uses the Pacific day", () => {
    expect(pacificDay(new Date("2026-12-18T07:00:00Z"))).toBe("2026-12-17");
    expect(pacificDay(new Date("2026-12-18T08:30:00Z"))).toBe("2026-12-18");
    expect(pacificDay(new Date("2026-07-18T06:30:00Z"))).toBe("2026-07-17");
  });
});

describe("usage", () => {
  it("reads the amount of a day and kind, 0 if missing", () => {
    const rows = [{ day: "2026-12-18", kind: "transcript_minutes", amount: 42 }];
    expect(usageOf(rows, "2026-12-18", "transcript_minutes")).toBe(42);
    expect(usageOf(rows, "2026-12-18", "transcript_embeddings")).toBe(0);
    expect(usageOf(rows, "2026-12-17", "transcript_minutes")).toBe(0);
  });

  it("computes the share of the cap", () => {
    expect(percentOf(60, 120)).toBe(50);
    expect(percentOf(300, 120)).toBe(100);
    expect(percentOf(0, 0)).toBe(0);
    expect(percentOf(5, 0)).toBe(100);
  });
});

describe("transcriptHeadline", () => {
  it("says the counts in one sentence", () => {
    expect(transcriptHeadline({ total: 0, counts: { done: 0, pending: 0, skipped: 0, failed: 0 } })).toMatch(/^Todavía/);
    expect(transcriptHeadline({ total: 4, counts: { done: 1, pending: 2, skipped: 0, failed: 1 } })).toBe(
      "De 4 vídeos: 1 transcrito, 2 en espera, 0 saltados, 1 con error.",
    );
  });
});
