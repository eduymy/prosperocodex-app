/**
 * PS5 firmware versions: parse, format and range checks (SPEC001 / RF2).
 * Same semantics as workers/src/workers/firmware.py and SQL public.is_valid_for_firmware.
 * A version is a number with at most two decimals (13.6 === 13.60).
 * In a range, null max means "and later"; null/null means "not firmware specific".
 */

const PATTERN = /^[vV]?(\d{1,2})(?:\.(\d{1,2}))?$/;

export class InvalidFirmwareError extends Error {
  constructor(value: unknown) {
    super(`invalid firmware version: ${JSON.stringify(value)}`);
    this.name = "InvalidFirmwareError";
  }
}

export function parse(value: string): number {
  const match = typeof value === "string" ? PATTERN.exec(value.trim()) : null;
  if (!match) throw new InvalidFirmwareError(value);
  const major = Number(match[1]);
  const minor = Number((match[2] ?? "0").padEnd(2, "0"));
  return (major * 100 + minor) / 100;
}

export function format(version: number): string {
  return version.toFixed(2);
}

/** Compare as integer hundredths to avoid floating point surprises. */
const cents = (v: number) => Math.round(v * 100);

export function inRange(fw: number, min: number | null, max: number | null): boolean {
  return (min === null || cents(fw) >= cents(min)) && (max === null || cents(fw) <= cents(max));
}
