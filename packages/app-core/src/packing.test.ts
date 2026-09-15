import { describe, expect, it } from "vitest";
import { applyTransform2D, identityTransform2D } from "@gridfinity-studio/document";
import type { Tool } from "@gridfinity-studio/document";
import { binUnitsForLayout, centerShiftForLayout, optimizeLayout, smallestBinThatFits, smallestPackedBin } from "./packing.js";

function rectTool(id: string, w: number, h: number): Tool {
  return {
    id,
    name: id,
    outlines: [
      {
        id: `${id}-o`,
        points: [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: h },
          { x: 0, y: h },
        ],
      },
    ],
    transform: identityTransform2D(),
    depthProfile: { kind: "constant", depthMm: 10 },
  };
}

describe("optimizeLayout", () => {
  it("fits two small tools in a large bin", () => {
    const result = optimizeLayout({
      tools: [rectTool("a", 20, 10), rectTool("b", 20, 10)],
      bounds: { widthMm: 80, depthMm: 80 },
      clearanceMm: 2,
    });
    expect(result.fitted).toBe(true);
    expect(result.placements).toHaveLength(2);
    expect(result.placements[0]!.toolId).not.toBe(result.placements[1]!.toolId);
  });

  it("rejects tools that cannot fit", () => {
    const result = optimizeLayout({
      tools: [rectTool("huge", 90, 90)],
      bounds: { widthMm: 40, depthMm: 40 },
      clearanceMm: 1,
    });
    expect(result.fitted).toBe(false);
  });
});

describe("smallestBinThatFits", () => {
  it("ceils to grid units", () => {
    expect(smallestBinThatFits(50, 80, 42)).toEqual({ unitsX: 2, unitsY: 2 });
  });
});

describe("smallestPackedBin", () => {
  const innerForUnits = (unitsX: number, unitsY: number) => ({
    widthMm: unitsX * 40,
    depthMm: unitsY * 40,
  });

  it("picks the smallest grid that can pack the tools", () => {
    const result = smallestPackedBin({
      tools: [rectTool("a", 32, 28), rectTool("b", 32, 28)],
      clearanceMm: 2,
      maxUnits: 6,
      boundsFor: innerForUnits,
    });
    expect(result.fitted).toBe(true);
    expect(result.unitsX * result.unitsY).toBe(2);
    expect(result.placements).toHaveLength(2);
  });

  it("recenters traces that still sit on the paper", () => {
    const wrench = rectTool("wrench", 20, 8);
    wrench.outlines[0] = {
      id: "o",
      points: [
        { x: 110, y: 200 },
        { x: 130, y: 200 },
        { x: 130, y: 208 },
        { x: 110, y: 208 },
      ],
    };
    const result = smallestPackedBin({
      tools: [wrench],
      clearanceMm: 2,
      maxUnits: 6,
      boundsFor: innerForUnits,
    });
    expect(result.fitted).toBe(true);
    expect(result.unitsX).toBe(1);
    expect(result.unitsY).toBe(1);
    const transform = result.placements[0]!.transform;
    const xs = wrench.outlines[0]!.points.map(
      (p) => applyTransform2D(p, transform).x,
    );
    const ys = wrench.outlines[0]!.points.map(
      (p) => applyTransform2D(p, transform).y,
    );
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-0.01);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(-0.01);
    expect(Math.max(...xs)).toBeLessThan(40);
    expect(Math.max(...ys)).toBeLessThan(40);
  });
});

describe("binUnitsForLayout", () => {
  const innerForUnits = (unitsX: number, unitsY: number) => ({
    widthMm: unitsX * 40,
    depthMm: unitsY * 40,
  });

  it("shrink-wraps the current tool arrangement", () => {
    const a = rectTool("a", 20, 10);
    const b = rectTool("b", 20, 10);
    b.transform = {
      ...identityTransform2D(),
      translation: { x: 30, y: 0 },
    };
    const result = binUnitsForLayout({
      tools: [a, b],
      maxUnits: 6,
      boundsFor: innerForUnits,
    });
    expect(result.unitsX).toBe(2);
    expect(result.unitsY).toBe(1);
    expect(result.shift.x).toBeCloseTo(0);
    expect(result.shift.y).toBeCloseTo(0);
  });

  it("keeps tools where they are instead of snapping them to the origin", () => {
    const tool = rectTool("a", 18, 12);
    tool.transform = {
      ...identityTransform2D(),
      translation: { x: 25, y: 8 },
    };
    const result = binUnitsForLayout({
      tools: [tool],
      maxUnits: 6,
      boundsFor: innerForUnits,
    });
    expect(result.unitsX).toBe(2);
    expect(result.unitsY).toBe(1);
    expect(result.shift.x).toBeCloseTo(0);
    expect(result.shift.y).toBeCloseTo(0);
  });

  it("only shifts when tools sit past the origin", () => {
    const tool = rectTool("a", 18, 12);
    tool.transform = {
      ...identityTransform2D(),
      translation: { x: -6, y: -4 },
    };
    const result = binUnitsForLayout({
      tools: [tool],
      maxUnits: 6,
      boundsFor: innerForUnits,
    });
    expect(result.shift.x).toBeCloseTo(6);
    expect(result.shift.y).toBeCloseTo(4);
  });

  it("grows when traces include clearance", () => {
    const tool = rectTool("a", 36, 12);
    tool.clearanceMm = 4.5;
    const result = binUnitsForLayout({
      tools: [tool],
      maxUnits: 6,
      boundsFor: innerForUnits,
    });
    expect(result.unitsX).toBe(2);
    expect(result.unitsY).toBe(1);
  });
});

describe("centerShiftForLayout", () => {
  it("moves a packed tool into the middle of the bin", () => {
    const tool = rectTool("a", 20, 10);
    const shift = centerShiftForLayout([tool], { widthMm: 80, depthMm: 80 });
    expect(shift.x).toBeCloseTo(30);
    expect(shift.y).toBeCloseTo(35);
  });
});
