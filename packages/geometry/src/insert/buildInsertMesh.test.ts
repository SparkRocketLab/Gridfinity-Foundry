import { describe, expect, it } from "vitest";
import {
  DEFAULT_GRIDFINITY_PROFILE,
  createEmptyDocument,
  identityTransform2D,
} from "@gridfinity-studio/document";
import { buildBinShellFeature } from "@gridfinity-studio/gridfinity";
import { footprintMm, heightMm } from "@gridfinity-studio/gridfinity";
import {
  buildInsertMesh,
  evaluateDocumentMeshes,
  pocketsFromDocument,
} from "../index.js";

describe("buildInsertMesh", () => {
  it("matches Gridfinity footprint and height", () => {
    const mesh = buildInsertMesh({
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true,
      wallThicknessMm: 1,
      pockets: [],
    });
    expect(mesh.positions.length).toBeGreaterThan(0);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      minX = Math.min(minX, mesh.positions[i]!);
      maxX = Math.max(maxX, mesh.positions[i]!);
      minY = Math.min(minY, mesh.positions[i + 1]!);
      maxY = Math.max(maxY, mesh.positions[i + 1]!);
      minZ = Math.min(minZ, mesh.positions[i + 2]!);
      maxZ = Math.max(maxZ, mesh.positions[i + 2]!);
    }
    const outer = footprintMm(2, 1);
    expect(maxX - minX).toBeCloseTo(outer.widthMm, 0);
    expect(maxY - minY).toBeCloseTo(outer.depthMm, 0);
    expect(maxZ - minZ).toBeCloseTo(heightMm(6), 0);
  });

  it("adds pocket vertices below the top", () => {
    const mesh = buildInsertMesh({
      unitsX: 2,
      unitsY: 2,
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: false,
      wallThicknessMm: 1,
      pocketOffsetMm: 2,
      pockets: [
        {
          depthMm: 12,
          points: [
            { x: 10, y: 10 },
            { x: 40, y: 10 },
            { x: 40, y: 30 },
            { x: 10, y: 30 },
          ],
        },
      ],
    });
    const topZ = heightMm(6);
    let foundFloor = false;
    for (let i = 2; i < mesh.positions.length; i += 3) {
      if (Math.abs(mesh.positions[i]! - (topZ - 12)) < 0.2) {
        foundFloor = true;
        break;
      }
    }
    expect(foundFloor).toBe(true);
  });

  it("keeps the pocket floor above the pocket offset", () => {
    const mesh = buildInsertMesh({
      unitsX: 2,
      unitsY: 2,
      heightUnits: 2,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: false,
      wallThicknessMm: 1,
      pocketOffsetMm: 8,
      pockets: [
        {
          depthMm: 20,
          points: [
            { x: 10, y: 10 },
            { x: 40, y: 10 },
            { x: 40, y: 30 },
            { x: 10, y: 30 },
          ],
        },
      ],
    });
    let minZ = Infinity;
    for (let i = 2; i < mesh.positions.length; i += 3) {
      minZ = Math.min(minZ, mesh.positions[i]!);
    }
    expect(minZ).toBeGreaterThanOrEqual(-0.01);
    let pocketFloor = Infinity;
    for (let i = 2; i < mesh.positions.length; i += 3) {
      const z = mesh.positions[i]!;
      if (z > 0.5) {
        pocketFloor = Math.min(pocketFloor, z);
      }
    }
    expect(pocketFloor).toBeGreaterThanOrEqual(8 - 0.2);
  });
});

describe("pocketsFromDocument", () => {
  it("maps image-space traces through the current paper calibration", () => {
    const doc = createEmptyDocument();
    const bin = buildBinShellFeature({
      id: "bin",
      unitsX: 3,
      unitsY: 2,
      heightUnits: 6,
    });
    if (bin.kind !== "binShell") {
      throw new Error("expected bin shell");
    }
    const imagePts = [
      { x: 100, y: 40 },
      { x: 180, y: 40 },
      { x: 180, y: 90 },
      { x: 100, y: 90 },
    ];
    const document = {
      ...doc,
      features: [bin],
      calibrations: [
        {
          id: "c",
          assetId: "photo",
          referenceLengthMm: 100,
          referenceSegment: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 } },
          homography: [0.5, 0, 0, 0, 0.5, 0, 0, 0, 1],
        },
      ],
      tools: [
        {
          id: "t1",
          name: "hex",
          outlineSpace: "image" as const,
          sourceAssetId: "photo",
          outlines: [{ id: "o", points: imagePts }],
          transform: identityTransform2D(),
          depthProfile: { kind: "constant" as const, depthMm: 10 },
          clearanceMm: 0,
        },
      ],
    };
    const pockets = pocketsFromDocument(document, bin);
    expect(pockets[0]!.points[0]!.x).toBeCloseTo(50);
    expect(pockets[0]!.points[0]!.y).toBeCloseTo(20);
    expect(document.tools[0]!.outlines[0]!.points[0]).toEqual({ x: 100, y: 40 });
  });
});

describe("evaluateDocumentMeshes insert", () => {
  it("builds an insert from binShell + tool", () => {
    const doc = createEmptyDocument();
    const bin = buildBinShellFeature({
      id: "bin",
      unitsX: 3,
      unitsY: 2,
      heightUnits: 6,
    });
    const result = evaluateDocumentMeshes({
      ...doc,
      features: [bin],
      tools: [
        {
          id: "t1",
          name: "hex",
          outlines: [
            {
              id: "o",
              points: [
                { x: 8, y: 8 },
                { x: 28, y: 8 },
                { x: 28, y: 18 },
                { x: 8, y: 18 },
              ],
            },
          ],
          transform: identityTransform2D(),
          depthProfile: { kind: "constant", depthMm: 10 },
          clearanceMm: 1,
        },
      ],
    });
    const errors = result.diagnostics.filter((d) => d.severity === "error");
    expect(errors).toEqual([]);
    expect(result.meshPreview.some((m) => m.role === "insert")).toBe(true);
  });
});
