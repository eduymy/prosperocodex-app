import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOGO_ARCS, LOGO_DOT_RADIUS, LOGO_STROKE } from "./logo-geometry";

describe("tab icon", () => {
  it("draws the same mark as <Logo>", () => {
    const svg = readFileSync(new URL("../../app/icon.svg", import.meta.url), "utf8");
    for (const d of LOGO_ARCS) expect(svg).toContain(`d="${d}"`);
    expect(svg).toContain(`stroke-width="${LOGO_STROKE}"`);
    expect(svg).toContain(`r="${LOGO_DOT_RADIUS}"`);
  });
});
