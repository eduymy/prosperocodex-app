import { describe, expect, it } from "vitest";
import { auditDiff, formatDuration, pageOf } from "./format";

describe("admin format helpers", () => {
  it("formats durations", () => {
    expect(formatDuration("2026-12-16T10:00:00Z", "2026-12-16T10:02:05Z")).toBe("2 min 5 s");
    expect(formatDuration("2026-12-16T10:00:00Z", "2026-12-16T10:00:45Z")).toBe("45 s");
    expect(formatDuration("2026-12-16T10:00:00Z", null)).toBe("—");
  });

  it("lists only changed fields", () => {
    expect(auditDiff({ w: 0.3, x: 1, k: ["a"] }, { w: 0.4, x: 1, k: ["a"] })).toEqual([{ field: "w", before: "0.3", after: "0.4" }]);
    expect(auditDiff(null, { name: "g" })).toEqual([{ field: "name", before: "—", after: "g" }]);
    expect(auditDiff({ reason: null }, { reason: "spam" })).toEqual([{ field: "reason", before: "null", after: "spam" }]);
  });

  it("clamps the page", () => {
    expect(pageOf(undefined)).toEqual({ page: 1, from: 0, to: 49 });
    expect(pageOf("3")).toEqual({ page: 3, from: 100, to: 149 });
    expect(pageOf("-1")).toEqual({ page: 1, from: 0, to: 49 });
  });
});
