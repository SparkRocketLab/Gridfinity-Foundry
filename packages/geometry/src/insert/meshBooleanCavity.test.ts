import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createEmptyDocument,
  identityTransform2D,
} from "@gridfinity-studio/document";
import { buildBinShellFeature } from "@gridfinity-studio/gridfinity";
import { makeBox } from "replicad";
import { beforeAll, describe, expect, it } from "vitest";
import { loadManifoldForTests } from "../opencascade/loadManifoldForTests.js";
import { loadOpenCascadeForTests } from "../opencascade/loadOpenCascadeForTests.js";
import { asSolid } from "../opencascade/solid.js";
import { importCadSolid } from "../opencascade/importCad.js";
import {
  cutBinWithStlMeshes,
  cutMeshWithZSweep,
  extrudeMeshCutterAlongZ,
  meshShapeFromStepSolid,
  meshShapeFromStepSolidDetailed,
  MESH_CUT_Z_SWEEP_STEP_MM,
} from "./meshBooleanCavity.js";

const FIXTURE_PATH = path.resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../test/fixtures/benchy-by-polymera.stp",
);

describe("cutMeshWithZSweep fused", () => {
  beforeAll(async () => {
    await loadOpenCascadeForTests();
    await loadManifoldForTests();
  }, 60_000);

  it("extrudes a cutter along +Z via minkowski", () => {
    const box = makeBox([-5, -5, 0], [5, 5, 10]).meshShape({
      tolerance: 0.3,
      angularTolerance: 0.7,
    });
    const before = box.boundingBox.bounds;
    const length = 12;
    const fused = extrudeMeshCutterAlongZ(box, length);
    const [[, , minZ], [, , maxZ]] = fused.boundingBox.bounds;
    const [, , beforeMaxZ] = before[1];
    expect(maxZ - minZ).toBeGreaterThanOrEqual(
      beforeMaxZ - before[0][2]! + length - 0.2,
    );
  });

  it("cuts with one fused Z-sweep instead of many steps", () => {
    const cavityTopZ = 20;
    const bin = makeBox([-20, -20, 0], [20, 20, 30]).meshShape({
      tolerance: 0.3,
      angularTolerance: 0.7,
    });
    const placed = makeBox([-5, -5, 14], [5, 5, 26]).meshShape({
      tolerance: 0.3,
      angularTolerance: 0.7,
    });

    const { bin: cut, steps } = cutMeshWithZSweep(
      bin,
      placed,
      cavityTopZ,
      MESH_CUT_Z_SWEEP_STEP_MM,
    );

    expect(steps).toBe(1);
    expect(cut.numTri()).toBeGreaterThan(0);
  });
});

describe("STEP Manifold hull + Z-sweep", () => {
  beforeAll(async () => {
    await loadOpenCascadeForTests();
    await loadManifoldForTests();
  }, 60_000);

  it("builds a Manifold cutter from Benchy via hull fallback", async () => {
    const bytes = await readFile(FIXTURE_PATH);
    const solid = await importCadSolid(bytes, "step");
    const cutter = meshShapeFromStepSolid(solid);
    expect(cutter.numTri()).toBeGreaterThan(0);
    const detailed = meshShapeFromStepSolidDetailed(solid);
    expect(detailed.method).toBe("hull");
    expect(detailed.shape.numTri()).toBeGreaterThan(0);
  }, 60_000);

  it(
    "cuts Benchy STP with fused Z-sweep through the cavity top",
    async () => {
      const buffer = await readFile(FIXTURE_PATH);
      const bytes = buffer.buffer.slice(
        buffer.byteOffset,
        buffer.byteOffset + buffer.byteLength,
      );
      const assetId = "cad-benchy";
      const uri = "cad://benchy/benchy-by-polymera.stp";
      const toolId = "tool-benchy";
      const binFeat = buildBinShellFeature({
        id: "mesh-bin",
        unitsX: 3,
        unitsY: 2,
        heightUnits: 8,
        lipDesign: "default",
        magnets: false,
      });
      const doc = {
        ...createEmptyDocument({ title: "STEP hull Z-sweep" }),
        features: [binFeat],
        assets: [{ id: assetId, kind: "step" as const, uri }],
        tools: [
          {
            id: toolId,
            name: "benchy-by-polymera",
            outlines: [
              {
                id: "foot",
                points: [
                  { x: -30, y: -16 },
                  { x: 30, y: -16 },
                  { x: 30, y: 16 },
                  { x: -30, y: 16 },
                ],
              },
            ],
            transform: identityTransform2D(),
            depthProfile: { kind: "constant" as const, depthMm: 24 },
            sourceAssetId: assetId,
            clearanceMm: 1.5,
            outlineSpace: "world" as const,
            meshBoundsMm: { sizeX: 60, sizeY: 33, sizeZ: 48 },
            meshLayoutFace: "bottom" as const,
            meshCutoutMode: "3d" as const,
          },
        ],
        arrangements: [
          {
            id: "layout",
            name: "Layout",
            targetFeatureId: binFeat.id,
            placements: [{ toolId, transform: identityTransform2D() }],
            clearanceMm: 1.5,
          },
        ],
      };

      const body = asSolid(makeBox([-80, -60, 0], [80, 60, 55]));
      const result = await cutBinWithStlMeshes(body, doc, 42, {
        [uri]: bytes,
        [assetId]: bytes,
      });

      expect(result.diagnostics.filter((d) => d.severity === "error")).toHaveLength(
        0,
      );
      expect(result.mesh.positions.length).toBeGreaterThan(0);
      expect(
        result.diagnostics.some((d) =>
          /STEP mesh cut \+ fused Z-sweep/i.test(d.message),
        ),
      ).toBe(true);
      expect(
        result.diagnostics.some((d) =>
          /convex hull fallback|AABB scale fallback/i.test(d.message),
        ),
      ).toBe(true);
    },
    120_000,
  );
});
