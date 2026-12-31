import { describe, expect, it } from "vitest";
import { alertTypeId, deleteTypeWarning, sortAlertTypes, typeWithName } from "./alert-types";

const DB_CHECK = /^[a-z0-9]+([_-][a-z0-9]+)*$/;

describe("alertTypeId", () => {
  it("takes the name without accents, capitals or signs", () => {
    expect(alertTypeId("Guías y tutoriales")).toBe("guias-y-tutoriales");
    expect(alertTypeId("  ¡HEN & kstuff!  ")).toBe("hen-kstuff");
    expect(alertTypeId("Año_2 (beta)")).toBe("ano-2-beta");
  });

  it("is empty when nothing of the name can be used", () => {
    expect(alertTypeId("¿¡ — !?")).toBe("");
    expect(alertTypeId("🎮")).toBe("");
    expect(alertTypeId("")).toBe("");
  });

  it("fits the CHECK of the database, also when cut at 40", () => {
    for (const label of ["a".repeat(60), `${"a".repeat(39)} b`, "x - - y", "-a-"]) {
      const id = alertTypeId(label);
      expect(id).toMatch(DB_CHECK);
      expect(id.length).toBeLessThanOrEqual(40);
    }
    expect(alertTypeId(`${"a".repeat(39)} b`)).toBe("a".repeat(39));
  });
});

describe("typeWithName", () => {
  const types = [
    { type: "warning", label: "Aviso de riesgo" },
    { type: "guide", label: "Guías y tutoriales" },
  ];
  it("finds the same name whatever its capitals, accents and spaces", () => {
    expect(typeWithName(types, " aviso  de RIESGO")?.type).toBe("warning");
    expect(typeWithName(types, "Guias y tutoriales")?.type).toBe("guide");
    expect(typeWithName(types, "Guías")).toBeUndefined();
  });

  it("lets a type keep its own name", () => {
    expect(typeWithName(types, "Aviso de riesgo", "warning")).toBeUndefined();
    expect(typeWithName(types, "Aviso de riesgo", "guide")?.type).toBe("warning");
  });
});

describe("sortAlertTypes", () => {
  it("orders by priority, then heavier first, then identifier", () => {
    const types = [
      { type: "b", priority: 2, weight: 1 },
      { type: "z", priority: 1, weight: 0.5 },
      { type: "c", priority: 2, weight: 2 },
      { type: "a_b", priority: 2, weight: 1 },
      { type: "a-b", priority: 2, weight: 1 },
    ];
    expect(sortAlertTypes(types).map((t) => t.type)).toEqual(["z", "c", "a-b", "a_b", "b"]);
    expect(types[0].type).toBe("b");
  });
});

describe("deleteTypeWarning", () => {
  it("says how many active alerts it has and what happens to them", () => {
    expect(deleteTypeWarning([])).toMatch(/^Ahora no tiene alertas activas/);
    expect(deleteTypeWarning([{ hidden: false }])).toMatch(/^Tiene 1 alerta activa\. Deja de verse/);
    const text = deleteTypeWarning([{ hidden: false }, { hidden: true }]);
    expect(text).toMatch(/^Tiene 2 alertas activas \(1 oculta\)\. Dejan de verse hasta la siguiente ingesta/);
    expect(text).toContain("Las ocultas siguen ocultas.");
  });
});
