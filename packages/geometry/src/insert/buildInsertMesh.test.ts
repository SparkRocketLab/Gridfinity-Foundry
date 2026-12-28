import { describe, expect, it } from "vitest";
import {
  DEFAULT_GRIDFINITY_PROFILE,
  createEmptyDocument,
  identityTransform2D,
} from "@gridfinity-studio/document";
import {
  buildBinShellFeature,
  footprintMm,
  heightMm,
} from "@gridfinity-studio/gridfinity";
import { buildInsertMesh, pocketsFromDocument } from "./buildInsertMesh.js";
import { evaluateDocumentMeshes } from "../baseplate/kernel.js";

describe("buildInsertMesh", () => {
  it("omits the missing cell of an L-shaped bin", () => {
    const mesh = buildInsertMesh({
      unitsX: 2,
      unitsY: 2,
      occupiedCells: [
        { col: 0, row: 0 },
        { col: 1, row: 0 },
        { col: 0, row: 1 },
      ],
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true,
      wallThicknessMm: 1.2,
      lipDesign: "default",
      pockets: [],
    });
    const missing = { x: 62.75, y: 62.75 };
    let nearMissingCup = 0;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i]!;
      const y = mesh.positions[i + 1]!;
      const z = mesh.positions[i + 2]!;
      if (z < 1 && Math.hypot(x - missing.x, y - missing.y) < 8) {
        nearMissingCup += 1;
      }
    }
    expect(nearMissingCup).toBe(0);
    expect(mesh.positions.length).toBeGreaterThan(0);
  });

  it("skips a split tile that has no occupied cells", () => {
    const doc = createEmptyDocument();
    const bin = buildBinShellFeature({
      id: "bin",
      unitsX: 3,
      unitsY: 1,
      heightUnits: 3,
      occupiedCells: [
        { col: 0, row: 0 },
        { col: 1, row: 0 },
      ],
      splitToBuildPlate: true,
      buildPlateWidthMm: 90,
      buildPlateDepthMm: 90,
    });
    const result = evaluateDocumentMeshes({
      ...doc,
      features: [bin],
    });
    expect(result.meshPreview.length).toBeGreaterThan(0);
    expect(result.meshPreview.length).toBeLessThan(3);
    for (const mesh of result.meshPreview) {
      expect(mesh.positions.length).toBeGreaterThan(0);
    }
  });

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

  it("raises the stacking lip above rim text by the emboss height", () => {
    const heightUnits = 6;
    const without = buildInsertMesh({
      unitsX: 1,
      unitsY: 1,
      heightUnits,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true,
      wallThicknessMm: 1.2,
      lipDesign: "default",
      pockets: [],
      topLabels: [],
    });
    const withText = buildInsertMesh({
      unitsX: 1,
      unitsY: 1,
      heightUnits,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true,
      wallThicknessMm: 1.2,
      lipDesign: "default",
      pockets: [],
      topLabels: [
        {
          content: "Label",
          sizeMm: 8,
          transform: identityTransform2D(),
          bounds: [
            { x: 10, y: -4 },
            { x: 10, y: 4 },
            { x: -10, y: 4 },
            { x: -10, y: -4 },
          ],
          glyphContours: [],
        },
      ],
    });
    let maxWithout = -Infinity;
    let maxWith = -Infinity;
    for (let i = 2; i < without.positions.length; i += 3) {
      maxWithout = Math.max(maxWithout, without.positions[i]!);
    }
    for (let i = 2; i < withText.positions.length; i += 3) {
      maxWith = Math.max(maxWith, withText.positions[i]!);
    }
    expect(maxWith).toBeCloseTo(maxWithout + 1, 1);
    expect(maxWith).toBeGreaterThan(heightMm(heightUnits));
  });

  it("hollows an empty tray into an open bin with wall and floor thickness", () => {
    const mesh = buildInsertMesh({
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true,
      wallThicknessMm: 2,
      pocketOffsetMm: 1.5,
      lipDesign: "none",
      pockets: [],
    });
    const topZ = heightMm(6);
    const floorZ = 4.75 + 1.5;
    let foundFloor = false;
    let foundInnerWall = false;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i]!;
      const y = mesh.positions[i + 1]!;
      const z = mesh.positions[i + 2]!;
      if (Math.abs(z - floorZ) < 0.2) {
        foundFloor = true;
      }
      if (
        Math.abs(z - topZ) > 0.5 &&
        Math.abs(z - floorZ) > 0.5 &&
        x > 2 &&
        x < 40 &&
        y > 2 &&
        y < 40
      ) {
        foundInnerWall = true;
      }
    }
    expect(foundFloor).toBe(true);
    expect(foundInnerWall).toBe(true);
  });

  it("leaves a filled bin solid up to the top", () => {
    const mesh = buildInsertMesh({
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true,
      wallThicknessMm: 1.2,
      pocketOffsetMm: 1.2,
      binStyle: "filled",
      lipDesign: "none",
      labelSlot: true,
      fingerScoop: true,
      compartmentsX: 2,
      compartmentsY: 2,
      pockets: [],
    });
    const topZ = heightMm(6);
    const floorZ = 4.75 + 1.2;
    let foundInteriorFloor = false;
    let maxZ = -Infinity;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i]!;
      const y = mesh.positions[i + 1]!;
      const z = mesh.positions[i + 2]!;
      maxZ = Math.max(maxZ, z);
      if (
        Math.abs(z - floorZ) < 0.2 &&
        x > 8 &&
        x < 75 &&
        y > 8 &&
        y < 33
      ) {
        foundInteriorFloor = true;
      }
    }
    expect(foundInteriorFloor).toBe(false);
    expect(maxZ).toBeCloseTo(topZ, 2);
  });

  it("scoops the cavity floor from the top for lightweight bins", () => {
    const mesh = buildInsertMesh({
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true,
      wallThicknessMm: 1.2,
      pocketOffsetMm: 3.6,
      binStyle: "lightweight",
      lipDesign: "none",
      pockets: [],
    });
    const ribFloorZ = 4.75 + 3.6;
    const scoopFloorZ = 4.75 + 1.0;
    let foundRib = false;
    let foundScoop = false;
    for (let i = 2; i < mesh.positions.length; i += 3) {
      const z = mesh.positions[i]!;
      if (Math.abs(z - ribFloorZ) < 0.15) {
        foundRib = true;
      }
      if (Math.abs(z - scoopFloorZ) < 0.15) {
        foundScoop = true;
      }
    }
    expect(foundRib).toBe(true);
    expect(foundScoop).toBe(true);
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

describe("meshPocketsFromDocument", () => {
  it("builds a world-space pocket from a mesh tool outline", async () => {
    const { meshPocketsFromDocument } = await import("./buildInsertMesh.js");
    const doc = createEmptyDocument();
    const bin = buildBinShellFeature({
      id: "bin",
      unitsX: 2,
      unitsY: 2,
      heightUnits: 6,
    });
    if (bin.kind !== "binShell") {
      throw new Error("expected bin shell");
    }
    const outline = [
      { x: -10, y: -5 },
      { x: 10, y: -5 },
      { x: 8, y: 12 },
      { x: -8, y: 10 },
    ];
    const document = {
      ...doc,
      features: [bin],
      tools: [
        {
          id: "mesh1",
          name: "Ghost",
          outlines: [{ id: "o1", points: outline }],
          transform: {
            translation: { x: 21, y: 21 },
            rotationDeg: 0,
            scale: { x: 1, y: 1 },
            mirrored: false,
          },
          depthProfile: { kind: "constant" as const, depthMm: 7.5 },
          meshBoundsMm: { sizeX: 20, sizeY: 20, sizeZ: 12 },
          meshSilhouetteMm: outline,
          meshCutoutMode: "2d" as const,
          clearanceMm: 1.5,
        },
      ],
      arrangements: [
        {
          id: "a",
          targetFeatureId: bin.id,
          placements: [
            {
              toolId: "mesh1",
              transform: {
                translation: { x: 21, y: 21 },
                rotationDeg: 0,
                scale: { x: 1, y: 1 },
                mirrored: false,
              },
            },
          ],
        },
      ],
    };
    const pockets = meshPocketsFromDocument(document, bin);
    expect(pockets).toHaveLength(1);
    expect(pockets[0]!.depthMm).toBe(7.5);
    expect(pockets[0]!.points.length).toBe(4);
    expect(pockets[0]!.points[0]).toEqual({ x: 11, y: 16 });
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

  it("cuts a finger notch after overlapping tool pockets", () => {
    const doc = createEmptyDocument();
    const bin = buildBinShellFeature({
      id: "bin",
      unitsX: 3,
      unitsY: 2,
      heightUnits: 6,
    });
    const tools = [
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
        depthProfile: { kind: "constant" as const, depthMm: 10 },
      },
      {
        id: "n1",
        name: "Finger notch",
        builtinShape: "fingerNotch" as const,
        outlineSpace: "world" as const,
        outlines: [
          {
            id: "slot",
            points: [
              { x: 0, y: 9 },
              { x: 50, y: 9 },
              { x: 50, y: 31 },
              { x: 0, y: 31 },
            ],
          },
        ],
        transform: identityTransform2D(),
        depthProfile: { kind: "constant" as const, depthMm: 13 },
      },
    ];
    const document = { ...doc, features: [bin], tools };
    const pockets = pocketsFromDocument(document, bin);
    expect(pockets.some((p) => p.role === "fingerNotch")).toBe(true);
    expect(
      pockets.find((p) => p.role === "fingerNotch")?.depthMm,
    ).toBe(13);
    expect(
      pockets.find((p) => p.role === "fingerNotch")?.slot?.diameterMm,
    ).toBeCloseTo(22);
    const result = evaluateDocumentMeshes(document);
    const errors = result.diagnostics.filter((d) => d.severity === "error");
    expect(errors).toEqual([]);
    expect(result.meshPreview.some((m) => m.role === "insert")).toBe(true);
  });

  it("keeps each tool pocket at its own depth and notch width", () => {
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
    const pockets = pocketsFromDocument(
      {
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
            depthProfile: { kind: "constant", depthMm: 12 },
          },
          {
            id: "t2",
            name: "driver",
            outlines: [
              {
                id: "o2",
                points: [
                  { x: 32, y: 8 },
                  { x: 48, y: 8 },
                  { x: 48, y: 20 },
                  { x: 32, y: 20 },
                ],
              },
            ],
            transform: identityTransform2D(),
            depthProfile: { kind: "constant", depthMm: 7 },
          },
          {
            id: "n1",
            name: "Finger notch",
            builtinShape: "fingerNotch",
            outlineSpace: "world",
            outlines: [
              {
                id: "slot",
                points: [
                  { x: -8, y: -8 },
                  { x: 8, y: -8 },
                  { x: 8, y: 8 },
                  { x: -8, y: 8 },
                ],
              },
            ],
            transform: identityTransform2D(),
            depthProfile: { kind: "constant", depthMm: 9 },
          },
        ],
      },
      bin,
    );
    expect(pockets.find((p) => p.role === "pocket" && p.depthMm === 12)).toBeTruthy();
    expect(pockets.find((p) => p.role === "pocket" && p.depthMm === 7)).toBeTruthy();
    expect(pockets.find((p) => p.role === "fingerNotch")?.depthMm).toBe(9);
    expect(pockets.find((p) => p.role === "fingerNotch")?.slot?.diameterMm).toBeCloseTo(16);
  });

  it("keeps the finger notch 2 mm above the pocket with a U-shaped trough", () => {
    const topZ = heightMm(6);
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
          role: "pocket",
          depthMm: 20,
          points: [
            { x: 18, y: 12 },
            { x: 48, y: 12 },
            { x: 48, y: 52 },
            { x: 18, y: 52 },
          ],
        },
        {
          role: "fingerNotch",
          depthMm: 18,
          points: [
            { x: 6, y: 24 },
            { x: 60, y: 24 },
            { x: 60, y: 40 },
            { x: 6, y: 40 },
          ],
        },
      ],
    });
    const zs: number[] = [];
    for (let i = 2; i < mesh.positions.length; i += 3) {
      zs.push(mesh.positions[i]!);
    }
    const pocketFloor = topZ - 20;
    const notchFloor = topZ - 18;
    const troughRadius = 8;
    expect(zs.some((z) => Math.abs(z - pocketFloor) < 0.25)).toBe(true);
    expect(zs.some((z) => Math.abs(z - notchFloor) < 0.35)).toBe(true);
    expect(
      zs.some((z) => Math.abs(z - (notchFloor + troughRadius)) < 0.35),
    ).toBe(true);
  });

  it("builds a half-pipe trough with hemispherical ends", () => {
    const topZ = heightMm(6);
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
          role: "fingerNotch",
          depthMm: 18,
          points: [
            { x: 10, y: 20 },
            { x: 50, y: 20 },
            { x: 50, y: 42 },
            { x: 10, y: 42 },
          ],
        },
      ],
    });
    const notchFloor = topZ - 18;
    let foundFloor = false;
    let maxY = -Infinity;
    let minY = Infinity;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const y = mesh.positions[i + 1]!;
      const z = mesh.positions[i + 2]!;
      if (Math.abs(z - notchFloor) < 0.4) {
        foundFloor = true;
      }
      if (Math.abs(z - (notchFloor + 11)) < 0.4) {
        maxY = Math.max(maxY, y);
        minY = Math.min(minY, y);
      }
    }
    expect(foundFloor).toBe(true);
    expect(maxY - minY).toBeGreaterThan(20);
  });

  it("keeps both hemispherical ends when a pocket crosses the notch", () => {
    const topZ = heightMm(6);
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
          role: "pocket",
          depthMm: 20,
          points: [
            { x: 22, y: 8 },
            { x: 50, y: 8 },
            { x: 50, y: 54 },
            { x: 22, y: 54 },
          ],
        },
        {
          role: "fingerNotch",
          depthMm: 18,
          points: [
            { x: 8, y: 20 },
            { x: 64, y: 20 },
            { x: 64, y: 42 },
            { x: 8, y: 42 },
          ],
        },
      ],
    });
    const notchFloor = topZ - 18;
    const equatorZ = notchFloor + 11;
    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i]!;
      const z = mesh.positions[i + 2]!;
      if (Math.abs(z - equatorZ) < 0.5) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
      }
    }
    expect(minX).toBeLessThan(12);
    expect(maxX).toBeGreaterThan(60);
  });

  it("does not put the finger groove on the tool pocket floor", () => {
    const topZ = heightMm(6);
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
          role: "pocket",
          depthMm: 20,
          points: [
            { x: 20, y: 10 },
            { x: 52, y: 10 },
            { x: 52, y: 54 },
            { x: 20, y: 54 },
          ],
        },
        {
          role: "fingerNotch",
          depthMm: 18,
          points: [
            { x: 6, y: 20 },
            { x: 66, y: 20 },
            { x: 66, y: 42 },
            { x: 6, y: 42 },
          ],
        },
      ],
    });
    const notchFloor = topZ - 18;
    let grooveInsidePocket = 0;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i]!;
      const y = mesh.positions[i + 1]!;
      const z = mesh.positions[i + 2]!;
      if (
        Math.abs(z - notchFloor) < 0.45 &&
        x > 24 &&
        x < 48 &&
        y > 24 &&
        y < 38
      ) {
        grooveInsidePocket += 1;
      }
    }
    expect(grooveInsidePocket).toBe(0);
  });

  it("keeps the pocket outline under the groove radius without a wall across the U", () => {
    const topZ = heightMm(6);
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
          role: "pocket",
          depthMm: 20,
          points: [
            { x: 20, y: 10 },
            { x: 52, y: 10 },
            { x: 52, y: 54 },
            { x: 20, y: 54 },
          ],
        },
        {
          role: "fingerNotch",
          depthMm: 18,
          points: [
            { x: 6, y: 20 },
            { x: 66, y: 20 },
            { x: 66, y: 42 },
            { x: 6, y: 42 },
          ],
        },
      ],
    });
    const pocketFloor = topZ - 20;
    const notchFloor = topZ - 18;
    let underRadius = 0;
    let openingCurtain = 0;
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const verts = [0, 1, 2].map((k) => {
        const idx = mesh.indices[i + k]! * 3;
        return {
          x: mesh.positions[idx]!,
          y: mesh.positions[idx + 1]!,
          z: mesh.positions[idx + 2]!,
        };
      });
      if (verts.some((v) => Math.abs(v.x - 20) > 0.25)) {
        continue;
      }
      const ys = verts.map((v) => v.y);
      const zs = verts.map((v) => v.z);
      const zMin = Math.min(...zs);
      const zMax = Math.max(...zs);
      const yMin = Math.min(...ys);
      const yMax = Math.max(...ys);
      if (
        yMax < 24 &&
        yMin > 19 &&
        zMin < pocketFloor + 0.4 &&
        zMax > notchFloor + 4
      ) {
        underRadius += 1;
      }
      if (
        yMin > 28 &&
        yMax < 35 &&
        zMin < notchFloor + 0.6 &&
        zMax > notchFloor + 4
      ) {
        openingCurtain += 1;
      }
    }
    expect(underRadius).toBeGreaterThan(0);
    expect(openingCurtain).toBe(0);
  });

  it("adds a stacking lip when lipDesign is default", () => {
    const mesh = buildInsertMesh({
      unitsX: 1,
      unitsY: 1,
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true,
      wallThicknessMm: 1,
      lipDesign: "default",
      pockets: [],
    });
    const topZ = heightMm(6);
    const lipBaseZ = topZ - 4.4;
    let nearLipBase = 0;
    let nearPeak = 0;
    let maxZ = -Infinity;
    for (let i = 2; i < mesh.positions.length; i += 3) {
      const z = mesh.positions[i]!;
      maxZ = Math.max(maxZ, z);
      if (Math.abs(z - lipBaseZ) < 0.15) {
        nearLipBase += 1;
      }
      if (Math.abs(z - topZ) < 0.15) {
        nearPeak += 1;
      }
    }
    expect(maxZ).toBeCloseTo(topZ, 1);
    expect(nearLipBase).toBeGreaterThan(0);
    expect(nearPeak).toBeGreaterThan(0);
  });

  it("omits the stacking lip on disabled cut sides", () => {
    const mesh = buildInsertMesh({
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true,
      wallThicknessMm: 1,
      lipDesign: "default",
      lipSides: { west: true, east: false, south: true, north: true },
      pockets: [],
    });
    const topZ = heightMm(6);
    const lipBaseZ = topZ - 4.4;
    const { widthMm, depthMm } = footprintMm(2, 1, DEFAULT_GRIDFINITY_PROFILE);
    let maxZWest = -Infinity;
    let maxZEast = -Infinity;
    let lipAtCutCorner = 0;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i]!;
      const y = mesh.positions[i + 1]!;
      const z = mesh.positions[i + 2]!;
      // Stay off the corners so north/south lip ends do not count as an east lip.
      if (y < 3.5 || y > depthMm - 3.5) {
        continue;
      }
      if (x < 1.5) {
        maxZWest = Math.max(maxZWest, z);
      }
      if (x > widthMm - 1.5) {
        maxZEast = Math.max(maxZEast, z);
      }
    }
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i]!;
      const y = mesh.positions[i + 1]!;
      const z = mesh.positions[i + 2]!;
      // North lip should reach the east cut face.
      if (
        z > lipBaseZ + 0.5 &&
        x > widthMm - 0.4 &&
        y > depthMm - 3 &&
        y < depthMm + 0.1
      ) {
        lipAtCutCorner += 1;
      }
    }
    expect(maxZWest).toBeCloseTo(topZ, 1);
    expect(maxZEast).toBeLessThanOrEqual(lipBaseZ + 0.35);
    expect(lipAtCutCorner).toBeGreaterThan(0);
  });

  it("uses square corners where the lip meets a cut side", () => {
    const mesh = buildInsertMesh({
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true,
      wallThicknessMm: 1,
      lipDesign: "default",
      lipSides: { west: true, east: false, south: true, north: true },
      pockets: [],
    });
    const topZ = heightMm(6);
    const { widthMm, depthMm } = footprintMm(2, 1, DEFAULT_GRIDFINITY_PROFILE);
    let sharpNe = 0;
    let diagonalLip = 0;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i]!;
      const y = mesh.positions[i + 1]!;
      const z = mesh.positions[i + 2]!;
      if (z < topZ - 5) {
        continue;
      }
      if (Math.abs(x - widthMm) < 0.2 && Math.abs(y - depthMm) < 0.2) {
        sharpNe += 1;
      }
      // Uniform-inset lip wrongly put the cut corner on the diagonal.
      if (
        Math.abs(x - (widthMm - 2.6)) < 0.3 &&
        Math.abs(y - (depthMm - 2.6)) < 0.3
      ) {
        diagonalLip += 1;
      }
    }
    expect(sharpNe).toBeGreaterThan(0);
    expect(diagonalLip).toBe(0);
  });
});
