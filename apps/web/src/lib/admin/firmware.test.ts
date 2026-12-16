import { describe, expect, it } from "vitest";
import { applyHref, formatRange, isStale, minusDays, todayMadrid } from "./firmware";

describe("dates", () => {
  it("uses the Madrid day", () => {
    expect(todayMadrid(new Date("2026-12-16T23:30:00Z"))).toBe("2026-12-17");
    expect(todayMadrid(new Date("2026-12-16T10:00:00Z"))).toBe("2026-12-16");
  });
  it("subtracts days across months", () => {
    expect(minusDays("2026-12-16", 30)).toBe("2026-11-16");
    expect(minusDays("2026-01-05", 10)).toBe("2025-12-26");
  });
  it("flags stale verifications", () => {
    expect(isStale("2026-11-15", "2026-12-16", 30)).toBe(true);
    expect(isStale("2026-11-16", "2026-12-16", 30)).toBe(false);
  });
});

describe("formatRange", () => {
  it("formats ranges", () => {
    expect(formatRange(7, 13.6)).toBe("7.00 – 13.60");
    expect(formatRange(13.6, 13.6)).toBe("13.60");
    expect(formatRange(1, null)).toBe("1.00 en adelante");
  });
});

describe("applyHref", () => {
  it("builds the prefilled form link", () => {
    expect(applyHref({ entry_id: "kstuff-ng", firmware_min: 1, firmware_max: 14, source_url: "https://github.com/a/b/releases/tag/v1.06" })).toBe(
      "/admin/firmware?editar=kstuff-ng&min=1.00&max=14.00&fuente=https%3A%2F%2Fgithub.com%2Fa%2Fb%2Freleases%2Ftag%2Fv1.06#editar",
    );
    expect(applyHref({ entry_id: "x", firmware_min: null, firmware_max: null, source_url: "https://a.b" })).toContain("max=&");
  });
});
