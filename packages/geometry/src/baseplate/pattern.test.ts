import { describe, expect, it } from "vitest";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import { GRIDFINITY } from "@gridfinity-studio/gridfinity";
import { baseplateCellOrigins, baseplatePadOrigins } from "./pattern.js";

describe("baseplateCellOrigins", () => {
  it("returns one origin per cell, shifted by spacers", () => {
    const origins = baseplateCellOrigins(3, 2, DEFAULT_GRIDFINITY_PROFILE, {
      westMm: 4,
      southMm: 5,
    });
    expect(origins).toHaveLength(6);
    expect(origins[0]).toEqual({ x: 21 + 4, y: 21 + 5 });
    expect(origins[5]).toEqual({
      x: 2 * 42 + 21 + 4,
      y: 1 * 42 + 21 + 5,
    });
  });
});

describe("baseplatePadOrigins", () => {
  it("places four pads around each cell center", () => {
    const cells = baseplateCellOrigins(2, 1, DEFAULT_GRIDFINITY_PROFILE, {
      westMm: 0,
      southMm: 0,
    });
    const pads = baseplatePadOrigins(cells, DEFAULT_GRIDFINITY_PROFILE);
    expect(pads).toHaveLength(8);
    const half = GRIDFINITY.magnetPitchMm / 2;
    expect(pads[0]).toEqual({ x: 21 - half, y: 21 - half });
  });
});
