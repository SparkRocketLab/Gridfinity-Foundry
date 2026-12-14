import { describe, expect, it } from "vitest";
import { uniqueRing } from "./uniqueRing.js";

describe("uniqueRing", () => {
  it("drops a repeated closing point and points closer than 1e-6 mm", () => {
    const ring = uniqueRing([
      { x: 0, y: 0 },
      { x: 1e-7, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 4 },
      { x: 0, y: 0 },
    ]);
    expect(ring).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 4 },
    ]);
  });

  it("keeps points just outside the tolerance", () => {
    expect(
      uniqueRing([
        { x: 0, y: 0 },
        { x: 2e-6, y: 0 },
      ]),
    ).toHaveLength(2);
  });
});
