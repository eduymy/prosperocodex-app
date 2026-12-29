import { describe, expect, it } from "vitest";
import { detectedRangeLabel, detectedSourceLabel, groupByKind } from "./radar-detected";
import { repoUrl } from "./radar";

const release = { origin: "release" as const, from_latest_release: true, latest_release_tag: "v2" };
const earlier = { ...release, from_latest_release: false };
const readme = { origin: "readme" as const, from_latest_release: null, latest_release_tag: "v2" };

describe("detectedRangeLabel", () => {
  it("formats a closed range from the latest release", () => {
    expect(detectedRangeLabel({ ...release, firmware_min: 9, firmware_max: 10.01 })).toBe("Firmware 9.00–10.01");
  });
  it("formats open ranges", () => {
    expect(detectedRangeLabel({ ...release, firmware_min: 7.61, firmware_max: null })).toBe("Firmware 7.61 en adelante");
    expect(detectedRangeLabel({ ...release, firmware_min: null, firmware_max: 13.6 })).toBe("Firmware hasta 13.60");
  });
  it("flags an earlier release and the README", () => {
    expect(detectedRangeLabel({ ...earlier, firmware_min: 9, firmware_max: 9 })).toBe(
      "Firmware 9.00–9.00 (según una release anterior)",
    );
    expect(detectedRangeLabel({ ...readme, firmware_min: 3, firmware_max: 4.51 })).toBe(
      "Firmware 3.00–4.51 (según el README)",
    );
  });
  it("does not speak of an earlier release when the latest one is unknown", () => {
    const entry = { ...earlier, latest_release_tag: null, firmware_min: 9, firmware_max: null };
    expect(detectedRangeLabel(entry)).toBe("Firmware 9.00 en adelante");
    expect(detectedSourceLabel(entry)).toBe("release");
  });
});

describe("detectedSourceLabel", () => {
  it("names the source of the firmware", () => {
    expect(detectedSourceLabel(release)).toBe("última release");
    expect(detectedSourceLabel(earlier)).toBe("release anterior");
    expect(detectedSourceLabel(readme)).toBe("README");
  });
});

describe("groupByKind", () => {
  const row = (kind: string, kind_order: number, n: number) => ({ kind, kind_label: kind.toUpperCase(), kind_order, n });

  it("groups any category in the database order, keeping the row order", () => {
    const groups = groupByKind([row("payload", 3, 1), row("emulator", 4, 2), row("payload", 3, 3), row("exploit", 1, 4)]);
    expect(groups.map((g) => [g.kind, g.label])).toEqual([
      ["exploit", "EXPLOIT"],
      ["payload", "PAYLOAD"],
      ["emulator", "EMULATOR"],
    ]);
    expect(groups[1].items.map((i) => i.n)).toEqual([1, 3]);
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
