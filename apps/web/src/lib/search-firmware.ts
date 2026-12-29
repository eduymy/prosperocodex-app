/**
 * SPEC009 / RF2, D2 — Which firmware `/buscar` searches for: the one chosen in the form (`fw`), else
 * the one written in the question, unless it was discarded with "Buscar sin este firmware" (`sinfw`,
 * which holds the version, so another one written later still applies). Pure.
 */

import { format, InvalidFirmwareError, parse } from "./firmware";
import { detectFirmware } from "./firmware-detection";
import { readFirmwareInput } from "./firmware-input";

export const MAX_FIRMWARE_SUGGESTIONS = 4;

export type FirmwarePlan = {
  /** Firmware the page searches for, chosen or detected ("9.00"), or null. */
  firmware: string | null;
  /** Set when `firmware` comes from the question: the page says so and offers to drop it. */
  detected: string | null;
  /** One click versions, only when nothing is applied. */
  suggestions: string[];
  /** Valid `sinfw` to carry along; null when the user chose a firmware. */
  discarded: string | null;
};

/** Canonical version, or null for anything that is not a firmware (never throws). */
export function canonicalFirmware(raw: string | null | undefined): string | null {
  try {
    return format(parse(readFirmwareInput(raw ?? "")));
  } catch (error) {
    if (error instanceof InvalidFirmwareError) return null;
    throw error;
  }
}

export function planFirmware(input: {
  q: string;
  fw: string;
  sinfw: string | undefined;
  latest: number | null;
}): FirmwarePlan {
  // An invalid `fw` is still a choice: the page shows its error and nothing is guessed.
  if (input.fw.trim() !== "") {
    return { firmware: canonicalFirmware(input.fw), detected: null, suggestions: [], discarded: null };
  }
  const discarded = canonicalFirmware(input.sinfw);
  const found = detectFirmware(input.q, input.latest);
  const detected = found.action === "apply" && found.firmware !== discarded ? found.firmware : null;
  const suggestions =
    found.action === "suggest"
      ? found.firmwares.filter((v) => v !== discarded).slice(0, MAX_FIRMWARE_SUGGESTIONS)
      : [];
  return { firmware: detected, detected, suggestions, discarded };
}
