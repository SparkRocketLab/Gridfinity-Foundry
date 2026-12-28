import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  cellCenterMm,
  magnetCentersInCell,
} from "@gridfinity-studio/gridfinity";
import { beforeAll, describe, expect, it } from "vitest";
import { loadOpenCascadeForTests } from "../opencascade/loadOpenCascadeForTests.js";
import {
  createEmptyDocument,
  identityTransform2D,
} from "@gridfinity-studio/document";
import { buildBinShellFeature } from "@gridfinity-studio/gridfinity";
import { evaluateDocument, exportDocumentSolids } from "../baseplate/kernel.js";
import { buildInsertSolid } from "./buildInsertSolid.js";
import type { InsertMeshParams } from "./buildInsertMesh.js";

function binParams(
  extra: Partial<InsertMeshParams> = {},
): InsertMeshParams {
  return {
    unitsX: 2,
    unitsY: 1,
    heightUnits: 6,
    profile: DEFAULT_GRIDFINITY_PROFILE,
    magnets: false,
    tray: true,
    wallThicknessMm: 1.2,
    lipDesign: "default",
    pockets: [],
    ...extra,
  };
}

function holeCenters(params: InsertMeshParams): Array<{ x: number; y: number }> {
  const centers: Array<{ x: number; y: number }> = [];
  for (let col = 0; col < params.unitsX; col += 1) {
    for (let row = 0; row < params.unitsY; row += 1) {
      const cell = cellCenterMm(col, row, params.profile);
      const cx = cell.x - GRIDFINITY.binClearanceMm / 2;
      const cy = cell.y - GRIDFINITY.binClearanceMm / 2;
      for (const offset of magnetCentersInCell(params.profile)) {
        centers.push({ x: cx + offset.x, y: cy + offset.y });
      }
    }
  }
  return centers;
}

function hasCylindricalWall(
  positions: Float32Array,
  center: { x: number; y: number },
  radiusMm: number,
  maxZ: number,
): boolean {
  const minHits = 6;
  let hits = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]!;
    const y = positions[i + 1]!;
    const z = positions[i + 2]!;
    if (z < -0.05 || z > maxZ) {
      continue;
    }
    const radial = Math.hypot(x - center.x, y - center.y);
    if (Math.abs(radial - radiusMm) <= 0.35) {
      hits += 1;
      if (hits >= minHits) {
        return true;
      }
    }
  }
  return false;
}

describe("buildInsertSolid magnet and screw holes", () => {
  beforeAll(async () => {
    await loadOpenCascadeForTests();
  }, 60_000);

  it("tessellates without writing STEP when skipStep is set", async () => {
    const built = await buildInsertSolid(binParams(), { skipStep: true });
    expect(built.mesh.positions.length).toBeGreaterThan(0);
    expect(built.step.byteLength).toBe(0);
  }, 60_000);

  it("builds an L-shaped tray without diagnostics errors", async () => {
    const built = await buildInsertSolid(
      binParams({
        unitsX: 2,
        unitsY: 2,
        occupiedCells: [
          { col: 0, row: 0 },
          { col: 1, row: 0 },
          { col: 0, row: 1 },
        ],
        magnets: true,
        labelSlot: true,
        fingerScoop: true,
        compartmentsX: 2,
        compartmentsY: 1,
        binStyle: "lightweight",
      }),
      { skipStep: true },
    );
    expect(built.mesh.positions.length).toBeGreaterThan(0);
    expect(built.diagnostics.filter((item) => item.severity === "error")).toEqual(
      [],
    );
  }, 60_000);

  it("builds a plain tray without hole diagnostics", async () => {
    const built = await buildInsertSolid(binParams());
    expect(built.mesh.positions.length).toBeGreaterThan(0);
    expect(built.step.byteLength).toBeGreaterThan(0);
    expect(built.diagnostics.filter((item) => item.severity === "error")).toEqual(
      [],
    );
    expect(
      built.diagnostics.some((item) => /Skipped (magnet|screw) hole/.test(item.message)),
    ).toBe(false);
  }, 60_000);

  it("cuts a magnet pocket at every cell corner", async () => {
    const params = binParams({ magnets: true });
    const built = await buildInsertSolid(params);
    const radius = params.profile.magnetDiameterMm / 2;
    const maxZ = params.profile.magnetDepthMm + 0.2;
    expect(built.mesh.positions.length).toBeGreaterThan(0);
    expect(
      built.diagnostics.some((item) => /Skipped magnet hole/.test(item.message)),
    ).toBe(false);
    for (const center of holeCenters(params)) {
      expect(hasCylindricalWall(built.mesh.positions, center, radius, maxZ)).toBe(
        true,
      );
    }
  }, 60_000);

  it("cuts screw holes through the base when magnets are off", async () => {
    const params = binParams({ magnets: false, screws: true });
    const built = await buildInsertSolid(params);
    const radius = GRIDFINITY.screwDiameterMm / 2;
    const maxZ = GRIDFINITY.baseThicknessMm;
    expect(
      built.diagnostics.some((item) => /Skipped screw hole/.test(item.message)),
    ).toBe(false);
    for (const center of holeCenters(params)) {
      expect(hasCylindricalWall(built.mesh.positions, center, radius, maxZ)).toBe(
        true,
      );
    }
  }, 60_000);

  it("cuts magnet pockets and screw holes together", async () => {
    const params = binParams({ magnets: true, screws: true });
    const built = await buildInsertSolid(params);
    const magnetRadius = params.profile.magnetDiameterMm / 2;
    const screwRadius = GRIDFINITY.screwDiameterMm / 2;
    expect(
      built.diagnostics.some((item) =>
        /Skipped (magnet|screw) hole/.test(item.message),
      ),
    ).toBe(false);
    for (const center of holeCenters(params)) {
      expect(
        hasCylindricalWall(
          built.mesh.positions,
          center,
          magnetRadius,
          params.profile.magnetDepthMm + 0.2,
        ),
      ).toBe(true);
      expect(
        hasCylindricalWall(
          built.mesh.positions,
          center,
          screwRadius,
          GRIDFINITY.baseThicknessMm,
        ),
      ).toBe(true);
    }
  }, 60_000);

  it("reports an error when a pocket cut cannot be built", async () => {
    const built = await buildInsertSolid(
      binParams({
        pockets: [
          {
            points: [
              { x: 10, y: 10 },
              { x: 20, y: 10 },
              { x: 10, y: 10 },
            ],
            depthMm: 8,
          },
        ],
      }),
    );
    expect(built.diagnostics.some((item) => item.severity === "error")).toBe(
      true,
    );
  }, 60_000);

  it("fails document evaluation when a pocket cut cannot be built", async () => {
    const doc = createEmptyDocument();
    const bin = buildBinShellFeature({
      id: "bin",
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
    });
    const result = await evaluateDocument({
      ...doc,
      features: [bin],
      tools: [
        {
          id: "bad-pocket",
          name: "flat",
          outlines: [
            {
              id: "o",
              points: [
                { x: 10, y: 10 },
                { x: 20, y: 10 },
                { x: 10, y: 10 },
              ],
            },
          ],
          transform: identityTransform2D(),
          depthProfile: { kind: "constant", depthMm: 8 },
          clearanceMm: 0,
          outlineSpace: "world",
        },
      ],
    });
    expect(result.diagnostics.some((item) => item.severity === "error")).toBe(
      true,
    );
    expect(result.meshPreview).toHaveLength(0);
  }, 60_000);

  it("evaluates a magnet bin through the OpenCascade insert path", async () => {
    const doc = createEmptyDocument();
    const bin = buildBinShellFeature({
      id: "bin",
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      magnets: true,
    });
    const result = await evaluateDocument({ ...doc, features: [bin] });
    expect(result.diagnostics.filter((item) => item.severity === "error")).toEqual(
      [],
    );
    expect(result.meshPreview.some((mesh) => mesh.role === "bin")).toBe(true);
    expect(result.meshPreview[0]?.positions.length).toBeGreaterThan(0);
    expect(result.solids.some((solid) => solid.role === "bin")).toBe(true);
    expect(result.solids[0]?.step.byteLength).toBeGreaterThan(0);
  }, 60_000);

  it("evaluates a pocketed insert through the OpenCascade insert path", async () => {
    const doc = createEmptyDocument();
    const bin = buildBinShellFeature({
      id: "bin",
      unitsX: 3,
      unitsY: 2,
      heightUnits: 6,
    });
    const result = await evaluateDocument({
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
    expect(result.diagnostics.filter((item) => item.severity === "error")).toEqual(
      [],
    );
    expect(result.meshPreview.some((mesh) => mesh.role === "insert")).toBe(true);
    expect(result.meshPreview[0]?.positions.length).toBeGreaterThan(0);
    expect(result.solids.some((solid) => solid.role === "insert")).toBe(true);
    expect(result.solids[0]?.step.byteLength).toBeGreaterThan(0);
  }, 60_000);

  it("skips insert STEP during preview evaluation and rebuilds it for export", async () => {
    const doc = createEmptyDocument();
    const bin = buildBinShellFeature({
      id: "bin",
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
    });
    const preview = await evaluateDocument(
      { ...doc, features: [bin] },
      { skipStep: true },
    );
    expect(preview.meshPreview.length).toBeGreaterThan(0);
    expect(preview.solids).toHaveLength(0);

    const exported = await exportDocumentSolids(
      { ...doc, features: [bin] },
      { step: true },
    );
    expect(exported.solids.length).toBeGreaterThan(0);
    expect(exported.solids[0]?.step.byteLength).toBeGreaterThan(0);
  }, 60_000);
});
