import { describe, expect, it } from "vitest";
import {
  isMeshTool,
  meshBoundsForLayoutFace,
  meshFacePreRotation,
  meshFootprintPoints,
  meshFootprintPolygon,
  meshPocketDepthMm,
  normalizeMeshCutoutMode,
  normalizeMeshLayoutFace,
} from "./shapes.js";
import { maxPocketDepthMm } from "./insertHeight.js";

describe("mesh tool helpers", () => {
  it("detects mesh tools", () => {
    expect(isMeshTool({ meshBoundsMm: { sizeX: 1, sizeY: 2, sizeZ: 3 } })).toBe(
      true,
    );
    expect(isMeshTool({})).toBe(false);
  });

  it("builds a clearance-grown footprint", () => {
    const points = meshFootprintPoints({ sizeX: 10, sizeY: 6 }, 1.5);
    expect(points).toEqual([
      { x: -6.5, y: -4.5 },
      { x: 6.5, y: -4.5 },
      { x: 6.5, y: 4.5 },
      { x: -6.5, y: 4.5 },
    ]);
    expect(meshFootprintPolygon("p1", { sizeX: 10, sizeY: 6 }, 0).id).toBe(
      "p1",
    );
  });

  it("uses half mesh Z + clearance for pocket depth", () => {
    expect(
      maxPocketDepthMm(
        [
          {
            depthProfile: { kind: "constant", depthMm: 5 },
            meshBoundsMm: { sizeX: 10, sizeY: 10, sizeZ: 12 },
            clearanceMm: 1.5,
          },
        ],
        20,
      ),
    ).toBe(7.5);
    expect(meshPocketDepthMm(12, 1.5)).toBe(7.5);
  });

  it("remaps footprint axes for six down-faces", () => {
    const bounds = { sizeX: 20, sizeY: 10, sizeZ: 8 };
    expect(meshBoundsForLayoutFace(bounds, "bottom")).toEqual(bounds);
    expect(meshBoundsForLayoutFace(bounds, "top")).toEqual(bounds);
    expect(meshBoundsForLayoutFace(bounds, "front")).toEqual({
      sizeX: 20,
      sizeY: 8,
      sizeZ: 10,
    });
    expect(meshBoundsForLayoutFace(bounds, "back")).toEqual({
      sizeX: 20,
      sizeY: 8,
      sizeZ: 10,
    });
    expect(meshBoundsForLayoutFace(bounds, "left")).toEqual({
      sizeX: 10,
      sizeY: 8,
      sizeZ: 20,
    });
    expect(meshBoundsForLayoutFace(bounds, "right")).toEqual({
      sizeX: 10,
      sizeY: 8,
      sizeZ: 20,
    });
    expect(normalizeMeshLayoutFace(undefined)).toBe("bottom");
    expect(normalizeMeshLayoutFace("side")).toBe("left");
    expect(normalizeMeshCutoutMode(undefined)).toBe("3d");
    expect(normalizeMeshCutoutMode("2d")).toBe("2d");
  });

  it("returns pre-rotation for each down-face", () => {
    expect(meshFacePreRotation("bottom")).toBeNull();
    expect(meshFacePreRotation("top")).toEqual({
      angleDeg: 180,
      axis: [1, 0, 0],
    });
    expect(meshFacePreRotation("front")).toEqual({
      angleDeg: 90,
      axis: [1, 0, 0],
    });
    expect(meshFacePreRotation("back")).toEqual({
      angleDeg: -90,
      axis: [1, 0, 0],
    });
    expect(meshFacePreRotation("left")).toEqual({
      angleDeg: -90,
      axis: [0, 1, 0],
    });
    expect(meshFacePreRotation("right")).toEqual({
      angleDeg: 90,
      axis: [0, 1, 0],
    });
  });
});
