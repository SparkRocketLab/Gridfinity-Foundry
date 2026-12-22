import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  cellCenterMm,
  magnetCentersInCell,
} from "@gridfinity-studio/gridfinity";
import { beforeAll, describe, expect, it } from "vitest";
import { loadOpenCascadeForTests } from "../opencascade/loadOpenCascadeForTests.js";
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

  it("builds a plain tray without hole diagnostics", async () => {
    const built = await buildInsertSolid(binParams());
    expect(built.mesh.positions.length).toBeGreaterThan(0);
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
});
