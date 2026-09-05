import { describe, expect, it } from "vitest";
import {
  PREVIEW_GAP_MM,
  maxCellsForBed,
  partitionUnits,
  segmentAssemblyOriginMm,
  splitBaseplatePlan,
} from "./split.js";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";

describe("partitionUnits", () => {
  it("returns a single part when total fits", () => {
    expect(partitionUnits(4, 5)).toEqual([4]);
  });

  it("splits into near-equal parts", () => {
    expect(partitionUnits(10, 5)).toEqual([5, 5]);
    expect(partitionUnits(11, 5)).toEqual([4, 4, 3]);
    expect(partitionUnits(8, 5)).toEqual([4, 4]);
  });
});

describe("maxCellsForBed", () => {
  it("floors usable bed by grid pitch", () => {
    expect(maxCellsForBed(220, 42, 2)).toBe(5);
    expect(maxCellsForBed(256, 42, 2)).toBe(6);
  });
});

describe("splitBaseplatePlan", () => {
  it("keeps a single segment when splitting is disabled", () => {
    const plan = splitBaseplatePlan({
      unitsX: 10,
      unitsY: 8,
      buildPlateWidthMm: 220,
      buildPlateDepthMm: 220,
      splitToBuildPlate: false,
    });
    expect(plan.segments).toHaveLength(1);
    expect(plan.segments[0]).toMatchObject({ unitsX: 10, unitsY: 8 });
  });

  it("keeps a single segment when the grid fits the bed", () => {
    const plan = splitBaseplatePlan({
      unitsX: 3,
      unitsY: 2,
      buildPlateWidthMm: 220,
      buildPlateDepthMm: 220,
    });
    expect(plan.segments).toHaveLength(1);
    expect(plan.segments[0]).toMatchObject({
      unitsX: 3,
      unitsY: 2,
    });
  });

  it("splits a large grid across the build plate", () => {
    const plan = splitBaseplatePlan({
      unitsX: 10,
      unitsY: 8,
      buildPlateWidthMm: 220,
      buildPlateDepthMm: 220,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    expect(plan.maxCellsX).toBe(5);
    expect(plan.maxCellsY).toBe(5);
    expect(plan.widths).toEqual([5, 5]);
    expect(plan.depths).toEqual([4, 4]);
    expect(plan.segments).toHaveLength(4);
  });

  it("offsets assembly origins with preview gaps", () => {
    const plan = splitBaseplatePlan({
      unitsX: 10,
      unitsY: 5,
      buildPlateWidthMm: 220,
      buildPlateDepthMm: 220,
    });
    const east = plan.segments.find((s) => s.tileCol === 1 && s.tileRow === 0)!;
    const origin = segmentAssemblyOriginMm(
      plan,
      east,
      DEFAULT_GRIDFINITY_PROFILE,
    );
    expect(origin.x).toBeCloseTo(5 * 42 + PREVIEW_GAP_MM);
    expect(origin.y).toBe(0);
  });
});
