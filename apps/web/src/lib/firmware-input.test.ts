import { describe, expect, it } from "vitest";
import { readFirmwareInput } from "./firmware-input";
import { decideFirmwareRoute } from "./firmware-route";
import { normalizeVersion } from "./radar";
import { buildFilteredSearchArgs, noSearchFilters, parseSearchParams } from "./search";
import { canonicalFirmware } from "./search-firmware";
import { showsConsoleCode } from "./search-live";

describe("readFirmwareInput (SPEC027 / CA6)", () => {
  it.each([
    ["26.07-14.20.00", "14.20"],
    ["  26.07-14.20.00  ", "14.20"],
    ["26.07 - 14.20.00", "14.20"],
    ["26.07\u201314.20.00", "14.20"],
    ["26.07\u201414.20.00", "14.20"],
    ["23.02-07.61.00", "7.61"],
    ["23.02-07.61.00.07-00.00.00.0.1", "7.61"],
    ["14.20.00", "14.20"],
    ["14,20", "14.20"],
    ["9,0", "9.00"],
    ["v14,20", "14.20"],
    ["14,20,00", "14.20"],
    ["26.07.14.20.00", "14.20"],
    ["26,07,14,20,00", "14.20"],
    ["26.07-14,20,00", "14.20"],
    ["23.02.07.61.00", "7.61"],
  ])("reads %s", (raw, fw) => {
    expect(readFirmwareInput(raw)).toBe(fw);
    expect(normalizeVersion(raw)).toBe(fw);
    expect(canonicalFirmware(raw)).toBe(fw);
    expect(parseSearchParams("kstuff", raw)).toMatchObject({ ok: true, value: { fw: Number(fw) } });
  });

  it.each([
    "26.07-14.200.00",
    "26.07-14.20.0",
    "26.07-114.20.00",
    "260.07-14.20.00",
    "26.07-14.20",
    "26.07-14.20.00.abc",
    "26.07-",
    "1.000.124",
    "1.2.3",
    "14.20.00.00",
    "9.00-10.01.00",
    "1.05-1.06.00",
    "19.07-14.20.00",
    "26.13-14.20.00",
    "26.00-14.20.00",
    "9.00.10.01.00",
    "26.07.14.20",
    "13,600",
    "9,10,11",
    "13,",
  ])("leaves %s as the error it was", (raw) => {
    expect(readFirmwareInput(raw)).toBe(raw);
    expect(normalizeVersion(raw)).toBeNull();
    expect(parseSearchParams("kstuff", raw)).toMatchObject({ ok: false });
  });

  it("redirects /firmware/<code> to the canonical address", () => {
    expect(decideFirmwareRoute("/firmware/26.07-14.20.00")).toEqual({ action: "redirect", location: "/firmware/14.20" });
  });

  it("searches the code as its firmware and keeps the question", () => {
    const parsed = parseSearchParams("kstuff 26.07-14.20.00", "");
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value.q).toBe("kstuff 26.07-14.20.00");
    expect(buildFilteredSearchArgs(parsed.value, noSearchFilters(new Date()).filters).query_text).toBe("kstuff 14.20");
  });

  it("rewrites the field only when it holds the code of the firmware on screen", () => {
    expect(showsConsoleCode("26.07-14.20.00", "14.20")).toBe(true);
    expect(showsConsoleCode("14.20", "14.20")).toBe(false);
    expect(showsConsoleCode("13.6", "13.6")).toBe(false);
    expect(showsConsoleCode("26.07-13.60.00", "14.20")).toBe(false);
  });
});
