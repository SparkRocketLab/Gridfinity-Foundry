import { describe, expect, it } from "vitest";
import {
  baseplateSizeMm,
  buildBinShellFeature,
  footprintMm,
  heightMm,
} from "./index.js";

describe("gridfinity math", () => {
  it("computes bin footprint with clearance", () => {
    expect(footprintMm(2, 1)).toEqual({ widthMm: 83.5, depthMm: 41.5 });
  });

  it("computes baseplate size without bin clearance", () => {
    expect(baseplateSizeMm(2, 3)).toEqual({ widthMm: 84, depthMm: 126 });
  });

  it("computes height from units", () => {
    expect(heightMm(6)).toBe(42);
  });
});

describe("feature builders", () => {
  it("builds a parametric bin shell feature", () => {
    const feature = buildBinShellFeature({
      unitsX: 2,
      unitsY: 2,
      heightUnits: 6,
      id: "bin-1",
    });
    expect(feature).toMatchObject({
      id: "bin-1",
      kind: "binShell",
      unitsX: 2,
      unitsY: 2,
      heightUnits: 6,
      stackingLip: true,
    });
  });
});
