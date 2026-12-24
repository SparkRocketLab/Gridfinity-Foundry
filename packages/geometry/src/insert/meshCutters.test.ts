import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createEmptyDocument,
  identityTransform2D,
} from "@gridfinity-studio/document";
import { buildBinShellFeature } from "@gridfinity-studio/gridfinity";
import { beforeAll, describe, expect, it } from "vitest";
import { makeBox } from "replicad";
import { cadBoundsMm } from "../opencascade/importCad.js";
import { loadOpenCascadeForTests } from "../opencascade/loadOpenCascadeForTests.js";
import { asSolid } from "../opencascade/solid.js";
import { MESH_CUT_Z_SWEEP_STEP_MM } from "./meshBooleanCavity.js";
import { documentHasStlMeshTools } from "./meshBooleanCavity.js";
import { buildMeshCutters, cutSolidWithZSweep } from "./meshCutters.js";

const FIXTURE_PATH = path.resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../test/fixtures/benchy-by-polymera.stp",
);

const ASSET_ID = "cad-benchy";
const ASSET_URI = "cad://benchy/benchy-by-polymera.stp";
const TOOL_ID = "tool-benchy";

const BENCHY_BOUNDS = {
  sizeX: 59.93,
  sizeY: 32.6,
  sizeZ: 48.0,
};

function meshCutoutDocument(options: {
  assetKind: "step" | "stl";
  cutoutMode?: "2d" | "3d";
  uri?: string;
}) {
  const bin = buildBinShellFeature({
    id: "mesh-bin",
    unitsX: 2,
    unitsY: 2,
    heightUnits: 8,
    lipDesign: "default",
    magnets: false,
  });
  const uri = options.uri ?? ASSET_URI;
  return {
    ...createEmptyDocument({ title: "Mesh cutout STEP" }),
    features: [bin],
    assets: [
      {
        id: ASSET_ID,
        kind: options.assetKind,
        uri,
      },
    ],
    tools: [
      {
        id: TOOL_ID,
        name: "Benchy",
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
        sourceAssetId: ASSET_ID,
        clearanceMm: 1.5,
        outlineSpace: "world" as const,
        meshBoundsMm: BENCHY_BOUNDS,
        meshLayoutFace: "bottom" as const,
        meshCutoutMode: options.cutoutMode ?? ("3d" as const),
      },
    ],
    arrangements: [
      {
        id: "mesh-layout",
        name: "Layout",
        targetFeatureId: bin.id,
        placements: [
          {
            toolId: TOOL_ID,
            transform: identityTransform2D(),
          },
        ],
        clearanceMm: 0,
      },
    ],
  };
}

describe("production 3D cutout path", () => {
  it("routes 3D STL and STEP tools through Manifold mesh booleans", () => {
    expect(
      documentHasStlMeshTools(meshCutoutDocument({ assetKind: "step" })),
    ).toBe(true);
    expect(
      documentHasStlMeshTools(
        meshCutoutDocument({
          assetKind: "stl",
          uri: "cad://benchy/benchy.stl",
        }),
      ),
    ).toBe(true);
  });

  it("leaves 2D STEP cutouts on the silhouette pocket path", () => {
    expect(
      documentHasStlMeshTools(
        meshCutoutDocument({ assetKind: "step", cutoutMode: "2d" }),
      ),
    ).toBe(false);
  });
});

describe("buildMeshCutters STEP/STP", () => {
  let stpBytes: ArrayBuffer;

  beforeAll(async () => {
    await loadOpenCascadeForTests();
    const buffer = await readFile(FIXTURE_PATH);
    stpBytes = buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength,
    );
  }, 60_000);

  it(
    "builds one cutter from Benchy STP for a 3D STEP tool",
    async () => {
      const doc = meshCutoutDocument({ assetKind: "step" });
      const { cutters, diagnostics } = await buildMeshCutters(doc, 40, {
        [ASSET_URI]: stpBytes,
        [ASSET_ID]: stpBytes,
      });
      expect(diagnostics.filter((d) => d.severity === "error")).toHaveLength(0);
      expect(cutters).toHaveLength(1);
      expect(
        diagnostics.some((d) => /AABB scale fallback/i.test(d.message)),
      ).toBe(true);
    },
    90_000,
  );

  it("reports missing CAD bytes", async () => {
    const doc = meshCutoutDocument({ assetKind: "step" });
    const { cutters, diagnostics } = await buildMeshCutters(doc, 40, {});
    expect(cutters).toHaveLength(0);
    expect(diagnostics.some((d) => d.severity === "error")).toBe(true);
    expect(diagnostics[0]?.message).toMatch(/Missing CAD bytes/i);
  });

  it("skips STL tools (Manifold path)", async () => {
    const doc = meshCutoutDocument({
      assetKind: "stl",
      uri: "cad://benchy/benchy.stl",
    });
    const { cutters, diagnostics } = await buildMeshCutters(doc, 40, {
      "cad://benchy/benchy.stl": stpBytes,
      [ASSET_ID]: stpBytes,
    });
    expect(cutters).toHaveLength(0);
    expect(diagnostics.filter((d) => d.severity === "error")).toHaveLength(0);
  });

  it("skips 2D cutout mode (silhouette pockets)", async () => {
    const doc = meshCutoutDocument({ assetKind: "step", cutoutMode: "2d" });
    const { cutters, diagnostics } = await buildMeshCutters(doc, 40, {
      [ASSET_URI]: stpBytes,
      [ASSET_ID]: stpBytes,
    });
    expect(cutters).toHaveLength(0);
    expect(diagnostics.filter((d) => d.severity === "error")).toHaveLength(0);
  });
});

describe("cutSolidWithZSweep", () => {
  beforeAll(async () => {
    await loadOpenCascadeForTests();
  }, 60_000);

  it("sweeps the cutter upward in 0.5mm steps like STL", () => {
    const cavityTopZ = 20;
    // Bin: 40×40×30 from z=0
    const bin = asSolid(makeBox([-20, -20, 0], [20, 20, 30]));
    // Cutter half-buried: 10×10×12 with bottom at z=14 (below cavity top)
    const placed = asSolid(makeBox([-5, -5, 14], [5, 5, 26]));
    expect(cadBoundsMm(placed).min.z).toBeLessThanOrEqual(cavityTopZ);

    const cutCalls: number[] = [];
    const { body, steps } = cutSolidWithZSweep(
      bin,
      placed,
      cavityTopZ,
      (current, cutter, stepIndex) => {
        cutCalls.push(stepIndex);
        return current.cut(cutter);
      },
      MESH_CUT_Z_SWEEP_STEP_MM,
    );

    // Initial cut + enough +0.5mm steps for cutter bottom to clear cavityTopZ.
    const expectedMinSteps =
      Math.ceil((cavityTopZ - 14) / MESH_CUT_Z_SWEEP_STEP_MM) + 1;
    expect(steps).toBeGreaterThanOrEqual(expectedMinSteps);
    expect(cutCalls.length).toBe(steps);
    expect(cadBoundsMm(body).sizeZ).toBeGreaterThan(0);
  });
});
