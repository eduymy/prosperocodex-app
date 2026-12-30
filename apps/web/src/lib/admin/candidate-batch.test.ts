import { describe, expect, it } from "vitest";
import { decodeReport, encodeReport } from "./batch-report";
import {
  approveItems,
  batchAction,
  batchSummary,
  heldReasonText,
  sensitiveReason,
  keptForm,
  parseSelection,
  readRows,
  type BatchReport,
} from "./candidate-batch";

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

function form(entries: [string, string][]) {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
}

describe("selection", () => {
  it("needs at least one and at most 100 candidates", () => {
    expect(parseSelection(form([]))).toMatchObject({ ok: false });
    expect(parseSelection(form([["id", id(1)], ["id", id(1)]]))).toEqual({ ok: true, value: [id(1)] });
    expect(parseSelection(form(Array.from({ length: 101 }, (_, i) => ["id", id(i)])))).toMatchObject({ ok: false });
  });

  it("only knows the two actions of the bar", () => {
    expect(batchAction("approve")).toBe("approve");
    expect(batchAction("ignore")).toBe("ignore");
    expect(batchAction("undo")).toBeNull();
  });
});

describe("approveItems", () => {
  it("sends each ticked one with its category and leaves out the ones without one", () => {
    const data = form([[`category_${id(1)}`, "games"], [`category_${id(2)}`, ""], [`category_${id(3)}`, "gone"]]);
    expect(approveItems(data, [id(1), id(2), id(3)], ["games", "tools"])).toEqual({
      items: [{ id: id(1), category: "games" }],
      missing: [id(2), id(3)],
    });
  });

  it("keeps what was ticked and chosen, to put it back", () => {
    const data = form([[`category_${id(1)}`, "games"], [`category_${id(2)}`, ""], ["reason_choice", "otro"], ["reason_other", " x "]]);
    expect(keptForm(data, [id(2)])).toEqual({ selected: [id(2)], categories: { [id(1)]: "games" }, reason: "otro", other: "x" });
  });
});

describe("report", () => {
  const rows = [
    { batch_id: "b", candidate_id: id(1), full_name: "a/ok", result: "approved" },
    { batch_id: "b", candidate_id: id(2), full_name: "a/sensitive", result: "sensitive" },
    { candidate_id: id(3), full_name: null, result: "not_found" },
  ];

  it("separates the done ones from the failed ones", () => {
    expect(readRows("approve", rows)).toEqual({
      done: 1,
      batchId: "b",
      failed: [{ name: "a/sensitive", code: "sensitive" }, { name: "Un candidato", code: "not_found" }],
    });
    expect(readRows("undo", [{ candidate_id: id(1), full_name: "a/b", result: "changed" }])).toMatchObject({ done: 0, batchId: null });
  });

  it("says how many were decided and how many not", () => {
    const failed = [{ name: "a/b", code: "no_category" }];
    expect(batchSummary({ action: "approve", done: 2, failed })).toBe(
      "2 candidatos aprobados; 1 no se ha podido. Se ingerirán en la próxima sincronización de GitHub.",
    );
    expect(batchSummary({ action: "ignore", done: 1, failed: [] })).toBe("1 candidato ignorado.");
    expect(batchSummary({ action: "approve", done: 0, failed })).toBe("No se ha aprobado ninguno; 1 no se ha podido.");
    expect(batchSummary({ action: "undo", done: 3, failed: [] })).toBe("Lote deshecho: 3 candidatos vuelven a como estaban.");
    expect(batchSummary({ action: "ignore", done: 0, failed: [], error: "Motivo: x" })).toBe("Motivo: x");
  });

  it("travels in a cookie that only its page load reads", () => {
    const report: BatchReport = { nonce: "n1", action: "ignore", done: 1, batchId: "b", failed: [] };
    const raw = encodeReport(report);
    expect(decodeReport(raw, "n1")).toEqual(report);
    expect(decodeReport(raw, "n2")).toBeNull();
    expect(decodeReport("broken", "n1")).toBeNull();
    expect(decodeReport(undefined, "n1")).toBeNull();
  });

  it("drops the form when it does not fit", () => {
    const categories = Object.fromEntries(
      Array.from({ length: 300 }, (_, i) => [id(i), Math.random().toString(36).repeat(3)]),
    );
    const report: BatchReport = { nonce: "n", action: "approve", done: 0, batchId: null, failed: [], keep: { selected: [], categories, reason: "", other: "" } };
    const decoded = decodeReport(encodeReport(report), "n");
    expect(decoded?.keep).toBeUndefined();
  });
});

describe("heldReasonText", () => {
  it("is readable for each reason", () => {
    expect(heldReasonText("stars", 50)).toBe("Pocas estrellas (menos de 50)");
    expect(heldReasonText("stars", null)).toBe("Pocas estrellas");
    expect(heldReasonText("lure", 50)).toBe("Posible cebo");
    expect(heldReasonText("unknown", 50)).toBe("Sin datos todavía");
  });
});

describe("sensitiveReason", () => {
  it("names the sensitive topics that found it", () => {
    expect(sensitiveReason(["topic:ps5", "topic:ps5-jailbreak"], ["ps5-jailbreak"], false)).toBe(
      "Es sensible porque lo encontró un tema sensible del descubrimiento (ps5-jailbreak).",
    );
  });

  it("says when the mark comes from a catalog, also with a topic", () => {
    expect(sensitiveReason(["catalog:x"], [], true)).toContain("en un catálogo");
    expect(sensitiveReason(["topic:a", "catalog:x"], ["a"], true)).toContain(" y porque ");
  });

  it("does not make a reason up", () => {
    expect(sensitiveReason(["topic:ps5"], [], false)).toContain("no consta el motivo");
  });
});
