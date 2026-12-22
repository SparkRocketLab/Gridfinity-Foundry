import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import {
  cadBoundsMm,
  importCadSolid,
  interleavedTrianglePositions,
  measureAndTessellateCad,
  measureCadBounds,
  offsetSolid,
  offsetSolidDetailed,
} from "./importCad.js";
import { loadOpenCascadeForTests } from "./loadOpenCascadeForTests.js";

const FIXTURE_PATH = path.resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../test/fixtures/benchy-by-polymera.stp",
);

/** Approximate AABB of Benchy by Polymera (mm). */
const BENCHY_BOUNDS = {
  sizeX: 59.93,
  sizeY: 32.6,
  sizeZ: 48.0,
};

/** Default mesh-cutout "small" clearance ({@link TRACE_OFFSET_STEP_MM}). */
const DEFAULT_CLEARANCE_MM = 1.5;

describe("importCad STEP/STP", () => {
  let stpBytes: Buffer;

  beforeAll(async () => {
    await loadOpenCascadeForTests();
    stpBytes = await readFile(FIXTURE_PATH);
  }, 60_000);

  it(
    "measures Benchy STP bounds",
    async () => {
      const bounds = await measureCadBounds(stpBytes, "step");
      expect(bounds.sizeX).toBeCloseTo(BENCHY_BOUNDS.sizeX, 0);
      expect(bounds.sizeY).toBeCloseTo(BENCHY_BOUNDS.sizeY, 0);
      expect(bounds.sizeZ).toBeCloseTo(BENCHY_BOUNDS.sizeZ, 0);
      expect(bounds.sizeX).toBeGreaterThan(0);
      expect(bounds.sizeY).toBeGreaterThan(0);
      expect(bounds.sizeZ).toBeGreaterThan(0);
    },
    60_000,
  );

  it(
    "imports Benchy STP and accepts zero clearance offset",
    async () => {
      const shape = await importCadSolid(stpBytes, "step");
      const before = cadBoundsMm(shape);
      const afterOffset = offsetSolid(shape, 0);
      const after = cadBoundsMm(afterOffset);
      expect(after.sizeX).toBeCloseTo(before.sizeX, 3);
      expect(after.sizeY).toBeCloseTo(before.sizeY, 3);
      expect(after.sizeZ).toBeCloseTo(before.sizeZ, 3);
    },
    60_000,
  );

  it(
    "applies default clearance to Benchy via offset fallback",
    async () => {
      const shape = await importCadSolid(stpBytes, "step");
      const before = cadBoundsMm(shape);
      // B-rep offset fails on this solid; AABB scale fallback must succeed.
      const grown = offsetSolid(shape, DEFAULT_CLEARANCE_MM);
      const after = cadBoundsMm(grown);
      expect(after.sizeX).toBeGreaterThanOrEqual(
        before.sizeX + 2 * DEFAULT_CLEARANCE_MM - 0.05,
      );
      expect(after.sizeY).toBeGreaterThanOrEqual(
        before.sizeY + 2 * DEFAULT_CLEARANCE_MM - 0.05,
      );
      expect(after.sizeZ).toBeGreaterThanOrEqual(
        before.sizeZ + 2 * DEFAULT_CLEARANCE_MM - 0.05,
      );
    },
    60_000,
  );

  it(
    "records the AABB fallback when Benchy B-rep offset fails",
    async () => {
      const shape = await importCadSolid(stpBytes, "step");
      const result = offsetSolidDetailed(shape, DEFAULT_CLEARANCE_MM);
      expect(result.method).toBe("aabb-scale");
      expect(result.growthMm.x).toBeGreaterThan(0);
      expect(result.growthMm.y).toBeGreaterThan(0);
      expect(result.growthMm.z).toBeGreaterThan(0);
    },
    60_000,
  );

  it(
    "tessellates Benchy STP for Orient preview mesh",
    async () => {
      const { bounds, trianglePositions } = await measureAndTessellateCad(
        stpBytes,
        "step",
      );
      expect(bounds.sizeX).toBeCloseTo(BENCHY_BOUNDS.sizeX, 0);
      expect(bounds.sizeY).toBeCloseTo(BENCHY_BOUNDS.sizeY, 0);
      expect(bounds.sizeZ).toBeCloseTo(BENCHY_BOUNDS.sizeZ, 0);
      // More than a single quad (rectangle footprint uses 2 tris = 18 floats).
      expect(trianglePositions.length).toBeGreaterThan(18);
      expect(trianglePositions.length % 9).toBe(0);
    },
    90_000,
  );

  it("interleaves indexed mesh triangles with stride", () => {
    // Two triangles sharing verts: (0,0,0)-(1,0,0)-(0,1,0) and (1,0,0)-(1,1,0)-(0,1,0)
    const positions = new Float32Array([
      0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0,
    ]);
    const indices = new Uint32Array([0, 1, 2, 1, 3, 2]);
    const interleaved = interleavedTrianglePositions(positions, indices, 40_000);
    expect(interleaved.length).toBe(18);
    expect(Array.from(interleaved.slice(0, 9))).toEqual([
      0, 0, 0, 1, 0, 0, 0, 1, 0,
    ]);
  });
});
