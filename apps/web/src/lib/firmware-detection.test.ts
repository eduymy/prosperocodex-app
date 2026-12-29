import { describe, expect, it } from "vitest";
import { detectFirmware } from "./firmware-detection";

const LATEST = 14.42;
const apply = (firmware: string) => ({ action: "apply", firmware });
const suggest = (...firmwares: string[]) => ({ action: "suggest", firmwares });
const none = { action: "none" };

describe("detectFirmware (SPEC009 / CA1)", () => {
  it.each([
    ["jailbreak 9.00", "9.00"],
    ["fw 2.50", "2.50"],
    ["10.01 homebrew", "10.01"],
    ["how to jailbreak 9.00?", "9.00"],
    ["jailbreak (9.00)", "9.00"],
    ["en 9.00.", "9.00"],
    ["FW9.00", "9.00"],
    ["Fw 9.00", "9.00"],
    ["FIRMWARE: 9.00", "9.00"],
    ["firmware=9.00", "9.00"],
    ["firmware version 2.50", "2.50"],
    ["firmware versión 2.50", "2.50"],
    ["FIRMWARE VERSIÓN 2.50", "2.50"],
    ["fw versio\u0301n 2.50", "2.50"],
    ["qué funciona en la versión 9.00", "9.00"],
    ["versión 1.05", "1.05"],
    ["VERSIÓN 1.05", "1.05"],
    ["versio\u0301n 1.05", "1.05"],
    ["en la versión 1.05", "1.05"],
    ["¿qué versión 2.50?", "2.50"],
    ["ps5 versión 1.05", "1.05"],
    ["jailbreak version 1.05", "1.05"],
    ["versión de ps5 1.05", "1.05"],
    ["versión de la consola 1.05", "1.05"],
    ["kstuff para la versión 9.00", "9.00"],
    ["última versión 9.00", "9.00"],
    ["jailbreak misma versión 9.00", "9.00"],
    ["latest version 9.00", "9.00"],
    ["versión 1.05 de la ps5", "1.05"],
    ["fw 9.0", "9.00"],
    ["fw v9.00", "9.00"],
    ["fw 15.99", "15.99"],
    ["3.00 homebrew", "3.00"],
    ["14.42 homebrew", "14.42"],
    ["9.00 kstuff para 9.00", "9.00"],
    ["v9.00 en firmware 9.00", "9.00"],
    ["ps5 9.00", "9.00"],
  ])("applies %s", (q, fw) => {
    expect(detectFirmware(q, LATEST)).toEqual(apply(fw));
  });

  it.each([
    ["kstuff 1.05", ["1.05"]],
    ["kstuff versión 1.05", ["1.05"]],
    ["kstuff version v4.10", ["4.10"]],
    ["kstuff versión 4.10", ["4.10"]],
    ["versión de kstuff 4.10", ["4.10"]],
    ["versión 4.10 de kstuff", ["4.10"]],
    ["la versión 1.05 de kstuff", ["1.05"]],
    ["ps5-payload-manager version 9.00", ["9.00"]],
    ["kstuff v4.10", ["4.10"]],
    ["kstuff V.4.10", ["4.10"]],
    ["de 9.00 a 10.01", ["9.00", "10.01"]],
    ["9.00-10.01", ["9.00", "10.01"]],
    ["9.00,10.01", ["9.00", "10.01"]],
    ["fw 9.00 o 10.01", ["9.00", "10.01"]],
    ["2.99 homebrew", ["2.99"]],
    ["15.99 homebrew", ["15.99"]],
    ["usb 3.0", ["3.00"]],
    ["jailbreak 13.6", ["13.60"]],
    ["fw 9", ["9.00"]],
    ["firmware 11", ["11.00"]],
  ])("only suggests for %s", (q, list) => {
    expect(detectFirmware(q, LATEST)).toEqual(suggest(...list));
  });

  it.each([
    "PS4 9.00",
    "ps4 fw 9.00",
    "PS 4 9.00",
    "PlayStation 4 jailbreak 9.00",
    "PS4 de 9.00 a 10.01",
    "como instalar homebrew",
    "ps5 jailbreak",
    "version 2",
    "top 10 payloads",
    "app 1.2.3",
    "fw 1.2.3",
    "fw 9.000",
    "fw 9,00",
    "fw 9.xx",
    "fw 100.00",
    "9.00a",
    "kstuff1.05",
    "192.168.1.1",
  ])("does nothing for %s", (q) => {
    expect(detectFirmware(q, LATEST)).toEqual(none);
  });

  it("without the latest firmware applies only after a keyword", () => {
    expect(detectFirmware("fw 9.00", null)).toEqual(apply("9.00"));
    expect(detectFirmware("jailbreak 9.00", null)).toEqual(suggest("9.00"));
    expect(detectFirmware("PS4 9.00", null)).toEqual(none);
  });
});
