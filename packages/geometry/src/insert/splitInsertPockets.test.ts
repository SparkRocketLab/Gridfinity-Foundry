import { describe, expect, it } from "vitest";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import { footprintMm } from "@gridfinity-studio/gridfinity";
import { pocketsForInsertSegment } from "./splitInsertPockets.js";

describe("pocketsForInsertSegment", () => {
  it("clips a pocket that straddles a tile boundary", () => {
    const pitch = DEFAULT_GRIDFINITY_PROFILE.gridSizeMm;
    const pockets = pocketsForInsertSegment(
      [
        {
          depthMm: 12,
          points: [
            { x: pitch - 10, y: 5 },
            { x: pitch + 10, y: 5 },
            { x: pitch + 10, y: 25 },
            { x: pitch - 10, y: 25 },
          ],
        },
      ],
      {
        id: "seg-0-0",
        tileCol: 0,
        tileRow: 0,
        originCol: 0,
        originRow: 0,
        unitsX: 1,
        unitsY: 1,
      },
      DEFAULT_GRIDFINITY_PROFILE,
    );
    expect(pockets.length).toBe(1);
    const outer = footprintMm(1, 1);
    const box = pockets[0]!.points.reduce(
      (acc, p) => ({
        minX: Math.min(acc.minX, p.x),
        maxX: Math.max(acc.maxX, p.x),
        minY: Math.min(acc.minY, p.y),
        maxY: Math.max(acc.maxY, p.y),
      }),
      { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity },
    );
    expect(box.maxX).toBeLessThanOrEqual(outer.widthMm + 1e-6);
    expect(box.minX).toBeGreaterThanOrEqual(-1e-6);
  });

  it("drops pockets that miss the segment", () => {
    const pitch = DEFAULT_GRIDFINITY_PROFILE.gridSizeMm;
    const pockets = pocketsForInsertSegment(
      [
        {
          depthMm: 12,
          points: [
            { x: pitch + 2, y: 2 },
            { x: pitch + 20, y: 2 },
            { x: pitch + 20, y: 20 },
            { x: pitch + 2, y: 20 },
          ],
        },
      ],
      {
        id: "seg-0-0",
        tileCol: 0,
        tileRow: 0,
        originCol: 0,
        originRow: 0,
        unitsX: 1,
        unitsY: 1,
      },
      DEFAULT_GRIDFINITY_PROFILE,
    );
    expect(pockets).toEqual([]);
  });
});
