import { describe, expect, it } from "vitest";
import { lipProfileRing } from "./stackingLip.js";

describe("lipProfileRing", () => {
  it("keeps cut-side corners flush and square instead of insetting diagonally", () => {
    const widthMm = 80;
    const depthMm = 40;
    const sides = { west: true, east: false, south: true, north: true };
    const ring = lipProfileRing(widthMm, depthMm, sides, 4, 2.6, 0, 4);
    const ne = ring.filter((p) => p.x > widthMm - 0.05 && p.y > depthMm - 3);
    // East is cut: NE sits on the east face (x = width), inset only from north.
    expect(ne.some((p) => Math.abs(p.x - widthMm) < 1e-6)).toBe(true);
    expect(ne.every((p) => Math.abs(p.x - widthMm) < 1e-6)).toBe(true);
    expect(ring.some((p) => Math.abs(p.x - (widthMm - 2.6)) < 0.2 && Math.abs(p.y - (depthMm - 2.6)) < 0.2)).toBe(
      false,
    );
  });
});
