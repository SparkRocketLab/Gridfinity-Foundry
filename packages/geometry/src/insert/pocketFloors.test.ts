import { describe, expect, it } from "vitest";
import type { MeshPreview } from "../types.js";
import { isToolPocketFloor, meshMaxZ } from "./pocketFloors.js";

function triangleMesh(
  points: Array<[number, number, number]>,
  normal: [number, number, number],
): MeshPreview {
  return {
    positions: new Float32Array(points.flat()),
    normals: new Float32Array([...normal, ...normal, ...normal]),
    role: "insert",
  };
}

describe("pocket floors", () => {
  it("treats a flat upward face below the rim as a cutout floor", () => {
    const floor = triangleMesh(
      [
        [1, 1, 5],
        [9, 1, 5],
        [1, 9, 5],
      ],
      [0, 0, 1],
    );
    expect(meshMaxZ(floor.positions)).toBe(5);
    expect(
      isToolPocketFloor(floor.positions, floor.normals, 0, 1, 2, 20),
    ).toBe(true);
  });

  it("leaves the top rim and curved notch faces on the base", () => {
    const top = triangleMesh(
      [
        [0, 0, 20],
        [10, 0, 20],
        [0, 10, 20],
      ],
      [0, 0, 1],
    );
    const notch = triangleMesh(
      [
        [2, 2, 7],
        [8, 2, 7],
        [2, 4, 9],
      ],
      [0, -0.4, 0.9],
    );
    expect(isToolPocketFloor(top.positions, top.normals, 0, 1, 2, 20)).toBe(
      false,
    );
    expect(
      isToolPocketFloor(notch.positions, notch.normals, 0, 1, 2, 20),
    ).toBe(false);
  });
});
