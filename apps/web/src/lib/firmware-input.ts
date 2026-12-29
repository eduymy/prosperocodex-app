/**
 * SPEC027 / D6 — The firmware as the PS5 shows it ("26.07-14.20.00": the firmware is what follows the
 * dash). Only for what a person writes: `parse` in `firmware.ts` is shared with the workers and stays
 * as it is, so this runs before it. Pure.
 */

import { format, parse } from "./firmware";

/**
 * A build the console can show: year 20 or later and a release from 01 to 12 ("23.02", "26.07"). Without
 * this, ranges and versions ("9.00-10.01.00", "1.05-1.06.00") would read as a code.
 */
const BUILD = String.raw`[2-9]\d\.(?:0[1-9]|1[0-2])`;
/** After the build's separator: firmware with two more digits, then any more groups of the long form. */
const FIRMWARE = String.raw`(\d{1,2}\.\d{2})\.\d{2}(?:\.\d{1,2}(?:-\d{2})?)*`;
const DASH = String.raw`\s*[\p{Pd}\u2212]\s*`;

/**
 * Console code, as a regex source (needs the `u` flag): build, dash and firmware
 * ("23.02-07.61.00.07-00.00.00.0.1"). Group 1 is the firmware.
 */
export const CONSOLE_CODE_SOURCE = `${BUILD}${DASH}${FIRMWARE}`;

/**
 * A whole field, commas already read as dots. The Spanish iPhone keypad has no dash, so a dot may
 * take its place here (not in questions). Or just the firmware and its final zeros ("14.20.00"; "9,10,11" is a list).
 */
const WRITTEN = new RegExp(String.raw`^(?:${BUILD}(?:${DASH}|\.)${FIRMWARE}|(\d{1,2}\.\d{2})\.00)$`, "u");
/** A plain version written with the decimal comma of that keypad ("14,20"). */
const WITH_COMMA = /^[vV]?\d{1,2},\d{1,2}$/;

/**
 * "26.07-14.20.00", "26.07.14.20.00", "14.20.00" or "14,20" → "14.20". Anything else is returned
 * untouched, for `parse` to judge.
 */
export function readFirmwareInput(raw: string): string {
  const value = raw.trim().replace(/,/g, ".");
  const match = WRITTEN.exec(value);
  if (match) return format(parse(match[1] ?? match[2]));
  return WITH_COMMA.test(raw.trim()) ? format(parse(value)) : raw;
}
