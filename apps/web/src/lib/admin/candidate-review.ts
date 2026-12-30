/** SPEC020 / RF4 — Pure logic of the candidate queue: frequent ignore reasons and its validation. */
import { text, type Result } from "./validation";

/** Stored as written in `github_candidates.ignored_reason`. */
export const IGNORE_REASONS = [
  "Solo para PS4 u otra consola",
  "No tiene relación con la scene de PS5",
  "Enlaza juegos, PKGs o firmwares",
  "Duplicado o fork sin cambios",
  "Abandonado o sin contenido útil",
] as const;

/** Value of the "Otro" radio: the reason is then the text of `reason_other`. */
export const OTHER_REASON = "otro";

/** Fields `reason_choice` (radio) and `reason_other` (text, only read with "Otro"). */
export function parseIgnoreChoice(form: { get(name: string): FormDataEntryValue | null; getAll(name: string): FormDataEntryValue[] }): Result<string> {
  const choice = text(form, "reason_choice");
  if ((IGNORE_REASONS as readonly string[]).includes(choice)) return { ok: true, value: choice };
  if (choice !== OTHER_REASON) return { ok: false, error: "Motivo: elige uno de la lista para ignorar." };
  const other = text(form, "reason_other");
  if (!other) return { ok: false, error: "Otro motivo: escríbelo para ignorar con «Otro»." };
  if (other.length > 300) return { ok: false, error: "Otro motivo: máximo 300 caracteres." };
  return { ok: true, value: other };
}

/**
 * Why the queue must not decide on this candidate, or null. Approving accepts any state (and ignoring did
 * too before SPEC021, leaving the repo of an approved one tracked), so the actions of the queue check it first.
 */
export function decisionBlocker(candidate: { state: string } | null): string | null {
  if (!candidate) return "El candidato ya no existe.";
  if (candidate.state === "pending") return null;
  if (candidate.state === "held") return "No se ha cambiado nada: el candidato está en espera. Decídelo en Repos, «En espera».";
  const state = candidate.state === "approved" ? "aprobado" : "ignorado";
  return `No se ha cambiado nada: el candidato ya estaba ${state}.`;
}
