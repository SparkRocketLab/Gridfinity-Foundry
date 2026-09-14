import { describe, expect, it } from "vitest";
import { DEFAULT_GRIDFINITY_PROFILE, splitBaseplatePlan } from "@gridfinity-studio/gridfinity";
import {
  cornerRadiiForLipSides,
  lipSideForEdge,
  lipSidesForSegment,
} from "./lipSides.js";

describe("lipSidesForSegment", () => {
  it("keeps all sides when the plate is not split", () => {
    const plan = splitBaseplatePlan({
      unitsX: 4,
      unitsY: 2,
      buildPlateWidthMm: 250,
      buildPlateDepthMm: 250,
      splitToBuildPlate: false,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    expect(plan.segments).toHaveLength(1);
    expect(lipSidesForSegment(plan, plan.segments[0]!)).toEqual({
      west: true,
      east: true,
      south: true,
      north: true,
    });
  });

  it("drops the lip only on faces created by a cut", () => {
    const plan = splitBaseplatePlan({
      unitsX: 8,
      unitsY: 2,
      buildPlateWidthMm: 250,
      buildPlateDepthMm: 250,
      splitToBuildPlate: true,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    expect(plan.segments.length).toBeGreaterThan(1);

    const west = plan.segments.find((s) => s.originCol === 0)!;
    const east = plan.segments.find(
      (s) => s.originCol + s.unitsX >= plan.totalUnitsX,
    )!;

    expect(lipSidesForSegment(plan, west)).toEqual({
      west: true,
      east: false,
      south: true,
      north: true,
    });
    expect(lipSidesForSegment(plan, east)).toEqual({
      west: false,
      east: true,
      south: true,
      north: true,
    });
  });
});

describe("cornerRadiiForLipSides", () => {
  it("squares corners that touch a cut side", () => {
    expect(
      cornerRadiiForLipSides(
        { west: true, east: false, south: true, north: true },
        4,
      ),
    ).toEqual({
      ne: 0,
      nw: 4,
      sw: 4,
      se: 0,
    });
  });

  it("keeps all corners rounded when every side has a lip", () => {
    expect(
      cornerRadiiForLipSides(
        { west: true, east: true, south: true, north: true },
        4,
      ),
    ).toEqual({
      ne: 4,
      nw: 4,
      sw: 4,
      se: 4,
    });
  });
});

describe("lipSideForEdge", () => {
  it("keeps the last north-edge segment as north at an east cut corner", () => {
    expect(lipSideForEdge(80, 40, 83.5, 40, 83.5, 40)).toBe("north");
    expect(lipSideForEdge(83.5, 36, 83.5, 40, 83.5, 40)).toBe("east");
  });
});
