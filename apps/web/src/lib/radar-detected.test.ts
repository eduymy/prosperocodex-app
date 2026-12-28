import { describe, expect, it } from "vitest";
import { detectedRangeLabel, detectedSourceLabel, groupByKind, repoUrl } from "./radar-detected";

describe("detectedRangeLabel", () => {
  it("formats a closed range from a release", () => {
    expect(detectedRangeLabel({ firmware_min: 9, firmware_max: 10.01, origin: "release" })).toBe("Firmware 9.00–10.01");
  });
  it("formats an open range", () => {
    expect(detectedRangeLabel({ firmware_min: 7.61, firmware_max: null, origin: "release" })).toBe("Firmware 7.61 en adelante");
  });
  it("flags a README range", () => {
    expect(detectedRangeLabel({ firmware_min: 3, firmware_max: 4.51, origin: "readme" })).toBe(
      "Firmware 3.00–4.51 (según el README)",
    );
  });
});

describe("detectedSourceLabel", () => {
  it("names the source", () => {
    expect(detectedSourceLabel("release")).toBe("release");
    expect(detectedSourceLabel("readme")).toBe("README");
  });
});

describe("groupByKind", () => {
  it("orders exploit, hen, payload and drops empty kinds", () => {
    const groups = groupByKind([
      { kind: "payload" as const, n: 1 },
      { kind: "exploit" as const, n: 2 },
      { kind: "payload" as const, n: 3 },
    ]);
    expect(groups.map((g) => g.kind)).toEqual(["exploit", "payload"]);
    expect(groups[1].items.map((i) => i.n)).toEqual([1, 3]);
    expect(groups[0].label).toBe("Exploits");
  });
  it("returns nothing for no rows", () => {
    expect(groupByKind([])).toEqual([]);
  });
});

describe("repoUrl", () => {
  it("points to the GitHub repo page", () => {
    expect(repoUrl("spec017-test/hen")).toBe("https://github.com/spec017-test/hen");
  });
});
