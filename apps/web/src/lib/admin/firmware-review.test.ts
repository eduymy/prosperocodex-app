import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { decodeReport, encodeReport } from "./batch-report";
import {
  countUnsupported,
  groupByCategory,
  groupKept,
  keepFailureText,
  keepSummary,
  latestChangedText,
  maxField,
  parseKeep,
  readKeepRows,
  type KeepReport,
} from "./firmware-review";

function form(seen: string, entries: [string, string][], ticked = entries.map(([id]) => id)) {
  const f = new FormData();
  f.set("seen", seen);
  for (const [id, max] of entries) f.set(maxField(id), max);
  for (const id of ticked) f.append("item", id);
  return f;
}

describe("parseKeep", () => {
  it("sends the firmware seen and the maximum shown of the ticked entries only", () => {
    expect(parseKeep(form("14.42", [["a", "13.60"], ["b-2", "7.00"], ["c", "1.00"]], ["a", "b-2", "a"]))).toEqual({
      ok: true,
      value: { seen: 14.42, items: [{ id: "a", firmware_max: 13.6 }, { id: "b-2", firmware_max: 7 }] },
    });
  });

  it("asks for a selection", () => {
    expect(parseKeep(form("14.42", [["a", "13.60"]], []))).toMatchObject({ ok: false, error: expect.stringMatching(/^Selección/) });
  });

  it("takes at most 100", () => {
    const many = Array.from({ length: 101 }, (_, i): [string, string] => [`e-${i}`, "1.00"]);
    expect(parseKeep(form("14.42", many))).toMatchObject({ ok: false, error: expect.stringContaining("100") });
  });

  it("rejects a manipulated form", () => {
    for (const f of [form("", [["a", "13.60"]]), form("14.42", [["a", "x"]]), form("14.42", [["A b", "1"]]), form("14.42", [], ["a"])]) {
      expect(parseKeep(f)).toMatchObject({ ok: false, error: expect.stringContaining("Recarga") });
    }
  });
});

describe("results", () => {
  const rows = [
    { batch_id: "b", entry_id: "a", name: "A", result: "kept" },
    { batch_id: "b", entry_id: "c", name: "C", result: "changed" },
    { batch_id: "b", entry_id: "d", name: null, result: "not_found" },
  ];

  it("splits done and failed, naming a deleted entry by its id", () => {
    expect(readKeepRows("keep", rows)).toEqual({ done: 1, batchId: "b", failed: [{ name: "C", code: "changed" }, { name: "d", code: "not_found" }] });
    expect(readKeepRows("undo", [{ entry_id: "a", name: "A", result: "reopened" }])).toEqual({ done: 1, batchId: null, failed: [] });
  });

  it("has a text for every result", () => {
    for (const code of ["already_resolved", "changed", "not_below", "not_found"]) {
      expect(keepFailureText("keep", code)).not.toBe(keepFailureText("keep", "other"));
    }
    expect(keepFailureText("undo", "changed")).not.toBe(keepFailureText("keep", "changed"));
  });

  it("summarizes", () => {
    expect(keepSummary({ action: "keep", done: 1, failed: [] })).toBe("1 herramienta sigue sin soporte y sale de la lista hasta el siguiente firmware.");
    expect(keepSummary({ action: "keep", done: 2, failed: [{ name: "C", code: "changed" }] })).toBe(
      "2 herramientas siguen sin soporte y salen de la lista hasta el siguiente firmware; 1 no se ha podido marcar.",
    );
    expect(keepSummary({ action: "keep", done: 0, failed: [{ name: "C", code: "changed" }] })).toMatch(/^No se ha marcado ninguna/);
    expect(keepSummary({ action: "undo", done: 2, failed: [] })).toBe("Deshecho: 2 herramientas vuelven a la lista.");
    expect(keepSummary({ action: "undo", done: 0, failed: [] })).toContain("no queda ninguna entrada");
    expect(keepSummary({ action: "undo", done: 0, failed: [{ name: "C", code: "changed" }] })).toBe("Deshecho; 1 había cambiado.");
    expect(keepSummary({ action: "keep", done: 0, failed: [], error: "Fallo" })).toBe("Fallo");
  });

  it("says the new firmware after FW003", () => {
    expect(latestChangedText(14.6)).toContain("14.60");
    expect(latestChangedText(null)).not.toContain("ahora es");
  });

  it("travels in the report cookie", () => {
    const report: KeepReport = { nonce: "n1", action: "keep", done: 1, batchId: "b", failed: [] };
    expect(decodeReport<KeepReport>(encodeReport(report), "n1")).toEqual(report);
    expect(decodeReport<KeepReport>(encodeReport(report), "n2")).toBeNull();
  });
});

it("groups consecutive rows by category", () => {
  const groups = groupByCategory([
    { kind: "a", kind_label: "A", id: 1 },
    { kind: "a", kind_label: "A", id: 2 },
    { kind: "b", kind_label: "B", id: 3 },
  ]);
  expect(groups.map((g) => [g.label, g.rows.map((r) => r.id)])).toEqual([["A", [1, 2]], ["B", [3]]]);
});

describe("countUnsupported", () => {
  const client = (answer: () => Promise<unknown>) => ({ from: () => ({ select: answer }) }) as unknown as SupabaseClient;

  it("counts, and is unknown when the view cannot be read", async () => {
    expect(await countUnsupported(client(async () => ({ count: 25, error: null })))).toBe(25);
    expect(await countUnsupported(client(async () => ({ count: 0, error: null })))).toBe(0);
    expect(await countUnsupported(client(async () => ({ count: null, error: null })))).toBeNull();
    expect(await countUnsupported(client(async () => ({ count: null, error: { message: "x" } })))).toBeNull();
    expect(await countUnsupported(client(() => Promise.reject(new Error("net"))))).toBeNull();
  });
});

describe("groupKept", () => {
  it("makes one group per batch, in the order they come", () => {
    const row = (batch_id: string, name: string) => ({ batch_id, name, reviewed_at: `at-${batch_id}` });
    expect(groupKept([row("b", "Two"), row("b", "Three"), row("a", "One")])).toEqual([
      { id: "b", at: "at-b", names: ["Two", "Three"] },
      { id: "a", at: "at-a", names: ["One"] },
    ]);
    expect(groupKept([])).toEqual([]);
  });
});
