import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { format, inRange, InvalidFirmwareError, parse } from "./firmware";

type Cases = {
  parse: { input: string; expected: string }[];
  invalid: string[];
  in_range: { fw: string; min: string | null; max: string | null; expected: boolean }[];
};

// Shared with workers/ and SQL tests (CA6).
const cases: Cases = JSON.parse(
  readFileSync(resolve(__dirname, "../../../../shared/firmware_cases.json"), "utf-8"),
);
const num = (v: string | null) => (v === null ? null : Number(v));

describe("parse + format", () => {
  it.each(cases.parse)("$input -> $expected", ({ input, expected }) => {
    expect(format(parse(input))).toBe(expected);
  });

  it.each(cases.invalid)("rejects %j", (value) => {
    expect(() => parse(value)).toThrow(InvalidFirmwareError);
  });

  it("rejects non strings", () => {
    expect(() => parse(null as unknown as string)).toThrow(InvalidFirmwareError);
  });
});

describe("inRange", () => {
  it.each(cases.in_range)("$fw in [$min, $max] -> $expected", ({ fw, min, max, expected }) => {
    expect(inRange(parse(fw), num(min), num(max))).toBe(expected);
  });
});
