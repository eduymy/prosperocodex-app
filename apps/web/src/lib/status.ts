/** Display metadata of the two status vocabularies (SPEC012 / RF9). Icons live in `StatusBadge`. */
export type StatusTone = "success" | "warning" | "neutral" | "danger";

export const VALIDITY_STATUS = {
  active: { label: "Activo", tone: "success" },
  deprecated: { label: "Obsoleto", tone: "neutral" },
  warning: { label: "Versión de prueba", tone: "warning" },
} as const satisfies Record<string, { label: string; tone: StatusTone }>;

export const MATRIX_STATUS = {
  works: { label: "Funciona", tone: "success" },
  partial: { label: "Por confirmar", tone: "warning" },
  // SPEC028 / D10: no longer offered; a row that may remain is never shown as working.
  patched: { label: "Sin soporte", tone: "neutral" },
} as const satisfies Record<string, { label: string; tone: StatusTone }>;

export type ValidityStatus = keyof typeof VALIDITY_STATUS;
export type MatrixStatus = keyof typeof MATRIX_STATUS;
