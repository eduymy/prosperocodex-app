import { describe, expect, it } from "vitest";
import { planFirmware } from "./search-firmware";

const plan = (q: string, fw = "", sinfw?: string) => planFirmware({ q, fw, sinfw, latest: 14.42 });

describe("planFirmware (SPEC009 / D2)", () => {
  it("applies the firmware written in the question", () => {
    expect(plan("jailbreak 9.00")).toEqual({ firmware: "9.00", detected: "9.00", suggestions: [], discarded: null });
  });

  it("lets the chosen firmware win, without notice, suggestion or sinfw", () => {
    const chosen = { firmware: "10.01", detected: null, suggestions: [], discarded: null };
    expect(plan("jailbreak 9.00", "10.01", "9.00")).toEqual(chosen);
    expect(plan("de 9.00 a 10.01", "10.01")).toEqual(chosen);
  });

  it("does not guess when the chosen firmware is invalid", () => {
    expect(plan("jailbreak 9.00", "abc")).toEqual({ firmware: null, detected: null, suggestions: [], discarded: null });
  });

  it("drops only the discarded version", () => {
    expect(plan("jailbreak 9.00", "", "9.00")).toEqual({ firmware: null, detected: null, suggestions: [], discarded: "9.00" });
    expect(plan("jailbreak 10.01", "", "9.00")).toMatchObject({ firmware: "10.01", discarded: "9.00" });
    expect(plan("jailbreak 9.00", "", " 9 ")).toMatchObject({ firmware: null, discarded: "9.00" });
  });

  it.each(["", "abc", "1", "true"])("ignores sinfw=%s unless it is a firmware", (sinfw) => {
    const result = plan("jailbreak 9.00", "", sinfw);
    expect(result.firmware).toBe("9.00");
    expect(result.discarded).toBe(sinfw === "1" ? "1.00" : null);
  });

  it("suggests at most four versions, without the discarded one", () => {
    expect(plan("de 9.00 a 10.01").suggestions).toEqual(["9.00", "10.01"]);
    expect(plan("de 9.00 a 10.01", "", "9.00").suggestions).toEqual(["10.01"]);
    expect(plan("4.00 5.00 6.00 7.00 8.00").suggestions).toEqual(["4.00", "5.00", "6.00", "7.00"]);
  });

  it("does nothing for a PS4 question", () => {
    expect(plan("PS4 9.00")).toEqual({ firmware: null, detected: null, suggestions: [], discarded: null });
  });
});
