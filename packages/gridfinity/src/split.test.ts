import { describe, expect, it } from "vitest";
import {
  PREVIEW_GAP_MM,
  maxCellsForBed,
  partitionUnits,
  segmentAssemblyOriginMm,
  spacersForSegment,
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
    expect(plan.rotateOnBed).toBe(false);
  });

  it("rotates the bed mapping to cut a 10×15 H2S split from 6 plates to 4", () => {
    const swapped = splitBaseplatePlan({
      unitsX: 10,
      unitsY: 15,
      buildPlateWidthMm: 340,
      buildPlateDepthMm: 320,
    });
    expect(swapped.rotateOnBed).toBe(true);
    expect(swapped.segments).toHaveLength(4);
    expect(swapped.maxCellsX).toBe(7);
    expect(swapped.maxCellsY).toBe(8);

    const native = splitBaseplatePlan({
      unitsX: 15,
      unitsY: 10,
      buildPlateWidthMm: 340,
      buildPlateDepthMm: 320,
    });
    expect(native.rotateOnBed).toBe(false);
    expect(native.segments).toHaveLength(4);
    expect(native.maxCellsX).toBe(8);
    expect(native.maxCellsY).toBe(7);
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

  it("keeps a 15×11 H2S plate at four tiles even with exact-fit spacers", () => {
    const plan = splitBaseplatePlan({
      unitsX: 15,
      unitsY: 11,
      buildPlateWidthMm: 340,
      buildPlateDepthMm: 320,
      spacers: {
        westMm: 4.1,
        eastMm: 4.1,
        southMm: 2.85,
        northMm: 2.85,
      },
    });
    expect(plan.segments).toHaveLength(4);
    expect(plan.widths).toHaveLength(2);
    expect(plan.depths).toHaveLength(2);
  });

  it("assigns outer-edge spacers only and includes them in origins", () => {
    const plan = splitBaseplatePlan({
      unitsX: 10,
      unitsY: 5,
      buildPlateWidthMm: 220,
      buildPlateDepthMm: 220,
    });
    const spacers = {
      westMm: 2,
      eastMm: 4,
      southMm: 1,
      northMm: 3,
    };
    const sw = plan.segments.find((s) => s.tileCol === 0 && s.tileRow === 0)!;
    const ne = plan.segments.find((s) => s.tileCol === 1 && s.tileRow === 0)!;
    expect(spacersForSegment(plan, sw, spacers)).toEqual({
      westMm: 2,
      eastMm: 0,
      southMm: 1,
      northMm: 3,
    });
    expect(spacersForSegment(plan, ne, spacers)).toEqual({
      westMm: 0,
      eastMm: 4,
      southMm: 1,
      northMm: 3,
    });
    const origin = segmentAssemblyOriginMm(
      plan,
      ne,
      DEFAULT_GRIDFINITY_PROFILE,
      spacers,
    );
    expect(origin.x).toBeCloseTo(2 + 5 * 42 + PREVIEW_GAP_MM);
  });
});
