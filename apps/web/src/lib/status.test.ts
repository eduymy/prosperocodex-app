import { describe, expect, it } from "vitest";
import { MATRIX_STATUS, VALIDITY_STATUS } from "./status";

describe("status labels", () => {
  it("labels every validity status in Spanish", () => {
    expect(Object.entries(VALIDITY_STATUS).map(([k, v]) => [k, v.label])).toEqual([
      ["active", "Activo"],
      ["deprecated", "Obsoleto"],
      ["warning", "Versión de prueba"],
    ]);
  });

  it("labels every matrix status in Spanish", () => {
    expect(Object.entries(MATRIX_STATUS).map(([k, v]) => [k, v.label])).toEqual([
      ["works", "Funciona"],
      ["partial", "Por confirmar"],
      ["patched", "Sin soporte"],
    ]);
  });
});
