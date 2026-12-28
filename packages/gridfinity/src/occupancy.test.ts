import { describe, expect, it } from "vitest";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import { GRIDFINITY, footprintMm } from "./math.js";
import {
  binOccupancyOutline,
  canRemoveOccupancyCell,
  canRestoreOccupancyCell,
  fullOccupancy,
  isFullRectangleOccupancy,
  isOccupancyConnected,
  normalizeOccupancy,
  occupancyAfterResize,
  occupiedBoundsMm,
  occupancyForSegment,
  offsetClosedRing,
  removeOccupancyCell,
  restoreOccupancyCell,
} from "./occupancy.js";

describe("bin occupancy", () => {
  it("treats missing occupancy as a full rectangle", () => {
    expect(normalizeOccupancy(2, 2, undefined)).toEqual(fullOccupancy(2, 2));
    expect(isFullRectangleOccupancy(2, 1, undefined)).toBe(true);
  });

  it("refuses a removal that disconnects or empties the bin", () => {
    const ell = [
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 0, row: 1 },
    ];
    expect(canRemoveOccupancyCell(2, 2, ell, 0, 0)).toBe(false);
    expect(removeOccupancyCell(2, 2, ell, 0, 0)).toBeNull();
    expect(canRemoveOccupancyCell(2, 2, ell, 1, 0)).toBe(true);
    expect(canRemoveOccupancyCell(1, 1, undefined, 0, 0)).toBe(false);
  });

  it("restores a neighboring empty cell and drops occupancy when full again", () => {
    const ell = removeOccupancyCell(2, 2, undefined, 1, 1);
    expect(ell).toEqual([
      { col: 0, row: 0 },
      { col: 0, row: 1 },
      { col: 1, row: 0 },
    ]);
    expect(canRestoreOccupancyCell(2, 2, ell ?? [], 1, 1)).toBe(true);
    expect(restoreOccupancyCell(2, 2, ell ?? [], 1, 1)).toBeUndefined();
  });

  it("clips occupancy when the bounding grid shrinks and fills new cells when it grows", () => {
    const ell = [
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 0, row: 1 },
    ];
    expect(occupancyAfterResize(2, 2, 1, 2, ell)).toBeUndefined();
    const grown = occupancyAfterResize(2, 2, 3, 2, ell);
    expect(grown?.some((cell) => cell.col === 2 && cell.row === 0)).toBe(true);
    expect(grown?.some((cell) => cell.col === 1 && cell.row === 1)).toBe(false);
  });

  it("keeps a full rectangle outline on the Gridfinity footprint", () => {
    const outline = binOccupancyOutline(2, 1, undefined);
    const xs = outline.map((point) => point.x);
    const ys = outline.map((point) => point.y);
    const outer = footprintMm(2, 1);
    expect(Math.min(...xs)).toBeCloseTo(0, 5);
    expect(Math.min(...ys)).toBeCloseTo(0, 5);
    expect(Math.max(...xs)).toBeCloseTo(outer.widthMm, 5);
    expect(Math.max(...ys)).toBeCloseTo(outer.depthMm, 5);
  });

  it("builds an L outline inside the 2 by 2 footprint", () => {
    const cells = [
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 0, row: 1 },
    ];
    expect(isOccupancyConnected(cells)).toBe(true);
    const bounds = occupiedBoundsMm(2, 2, cells, DEFAULT_GRIDFINITY_PROFILE);
    const outer = footprintMm(2, 2);
    expect(bounds.widthMm).toBeCloseTo(outer.widthMm, 5);
    expect(bounds.depthMm).toBeCloseTo(outer.depthMm, 5);
    const outline = binOccupancyOutline(2, 2, cells);
    expect(outline.length).toBeGreaterThan(8);
    expectNotchWallClearance(outline, 41.5, 41.5);
    expectRadiusedConcaveCorner(outline, 45.5, 45.5, GRIDFINITY.socketCornerRadiusMm);
    expectClearsNeighborCell(outline, 1, 1);
  });

  it("radii S-bin inner corners and keeps neighbor clearance", () => {
    const cells = [
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 1, row: 1 },
      { col: 2, row: 1 },
    ];
    const outline = binOccupancyOutline(3, 2, cells);
    expectRadiusedConcaveCorner(outline, 38, 45.5, GRIDFINITY.socketCornerRadiusMm);
    expectRadiusedConcaveCorner(outline, 87.5, 38, GRIDFINITY.socketCornerRadiusMm);
    expectClearsNeighborCell(outline, 0, 1);
    expectClearsNeighborCell(outline, 2, 0);
  });

  it("clips occupancy into a split segment and marks empty tiles", () => {
    const ell = [
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 0, row: 1 },
    ];
    expect(occupancyForSegment(ell, 0, 0, 1, 2)).toEqual({
      empty: false,
    });
    expect(occupancyForSegment(ell, 0, 0, 2, 1)).toEqual({
      empty: false,
    });
    expect(occupancyForSegment(ell, 1, 1, 1, 1)).toEqual({ empty: true });
    expect(occupancyForSegment(undefined, 0, 0, 2, 1)).toEqual({
      empty: false,
    });
  });

  it("insets a closed ring without changing vertex count", () => {
    const outline = binOccupancyOutline(2, 2, [
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 0, row: 1 },
    ]);
    const inset = offsetClosedRing(outline, 1.2);
    expect(inset).toHaveLength(outline.length);
  });
});

function expectNotchWallClearance(
  outline: Array<{ x: number; y: number }>,
  eastMm: number,
  northMm: number,
): void {
  const eastWall = outline.filter(
    (point) => Math.abs(point.x - eastMm) < 0.05 && point.y > northMm + 4,
  );
  const northWall = outline.filter(
    (point) => Math.abs(point.y - northMm) < 0.05 && point.x > eastMm + 4,
  );
  expect(eastWall.length).toBeGreaterThan(0);
  expect(northWall.length).toBeGreaterThan(0);
}

function expectRadiusedConcaveCorner(
  outline: Array<{ x: number; y: number }>,
  centerX: number,
  centerY: number,
  radiusMm: number,
): void {
  const arc = outline.filter((point) => {
    const distance = Math.hypot(point.x - centerX, point.y - centerY);
    return distance > radiusMm - 0.4 && distance < radiusMm + 0.4;
  });
  expect(arc.length).toBeGreaterThanOrEqual(3);
  for (const point of arc) {
    expect(Math.hypot(point.x - centerX, point.y - centerY)).toBeCloseTo(
      radiusMm,
      2,
    );
  }
}

function expectClearsNeighborCell(
  outline: Array<{ x: number; y: number }>,
  col: number,
  row: number,
): void {
  const pitch = GRIDFINITY.gridSizeMm;
  const clearance = GRIDFINITY.binClearanceMm;
  const radius = GRIDFINITY.socketCornerRadiusMm;
  const x0 = col * pitch;
  const y0 = row * pitch;
  const x1 = x0 + pitch - clearance;
  const y1 = y0 + pitch - clearance;
  const hits = outline.filter((point) =>
    pointInRoundedRect(point, x0, y0, x1, y1, radius),
  );
  expect(hits).toEqual([]);
}

function pointInRoundedRect(
  point: { x: number; y: number },
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
): boolean {
  if (point.x < x0 - 1e-6 || point.x > x1 + 1e-6) {
    return false;
  }
  if (point.y < y0 - 1e-6 || point.y > y1 + 1e-6) {
    return false;
  }
  const cx = Math.min(Math.max(point.x, x0 + radius), x1 - radius);
  const cy = Math.min(Math.max(point.y, y0 + radius), y1 - radius);
  return Math.hypot(point.x - cx, point.y - cy) <= radius + 1e-6;
}
