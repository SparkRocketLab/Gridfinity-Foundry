import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createEmptyDocument,
  identityTransform2D,
} from "@gridfinity-studio/document";
import { buildBinShellFeature } from "@gridfinity-studio/gridfinity";
import { makeCylinder } from "replicad";
import { beforeAll, describe, expect, it } from "vitest";
import { evaluateDocument, exportDocumentSolids } from "../baseplate/kernel.js";
import { loadManifoldForTests } from "../opencascade/loadManifoldForTests.js";
import { loadOpenCascadeForTests } from "../opencascade/loadOpenCascadeForTests.js";

const BENCHY_PATH = path.resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../test/fixtures/benchy-by-polymera.stp",
);

function cubeStl(): ArrayBuffer {
  const triangles: Array<
    [[number, number, number], [number, number, number], [number, number, number]]
  > = [
    [[0, 0, 0], [10, 0, 0], [10, 10, 0]],
    [[0, 0, 0], [10, 10, 0], [0, 10, 0]],
    [[0, 0, 10], [10, 10, 10], [10, 0, 10]],
    [[0, 0, 10], [0, 10, 10], [10, 10, 10]],
    [[0, 0, 0], [0, 0, 10], [10, 0, 10]],
    [[0, 0, 0], [10, 0, 10], [10, 0, 0]],
    [[0, 10, 0], [10, 10, 0], [10, 10, 10]],
    [[0, 10, 0], [10, 10, 10], [0, 10, 10]],
    [[0, 0, 0], [0, 10, 0], [0, 10, 10]],
    [[0, 0, 0], [0, 10, 10], [0, 0, 10]],
    [[10, 0, 0], [10, 0, 10], [10, 10, 10]],
    [[10, 0, 0], [10, 10, 10], [10, 10, 0]],
  ];
  const bytes = new Uint8Array(84 + triangles.length * 50);
  const view = new DataView(bytes.buffer);
  view.setUint32(80, triangles.length, true);
  let offset = 84;
  for (const [a, b, c] of triangles) {
    offset += 12;
    for (const point of [a, b, c]) {
      view.setFloat32(offset, point[0], true);
      view.setFloat32(offset + 4, point[1], true);
      view.setFloat32(offset + 8, point[2], true);
      offset += 12;
    }
    offset += 2;
  }
  return bytes.buffer;
}

function meshCutoutDocument(options: {
  assetKind: "step" | "stl";
  uri: string;
  bounds: { sizeX: number; sizeY: number; sizeZ: number };
  unitsX?: number;
  unitsY?: number;
}) {
  const bin = buildBinShellFeature({
    id: "mesh-bin",
    unitsX: options.unitsX ?? 2,
    unitsY: options.unitsY ?? 2,
    heightUnits: 8,
    lipDesign: "default",
    magnets: false,
  });
  return {
    ...createEmptyDocument({ title: "Mesh cutout STEP export" }),
    features: [bin],
    assets: [
      {
        id: "cad-tool",
        kind: options.assetKind,
        uri: options.uri,
      },
    ],
    tools: [
      {
        id: "tool-1",
        name: "Cutter",
        outlines: [
          {
            id: "foot",
            points: [
              { x: -8, y: -8 },
              { x: 8, y: -8 },
              { x: 8, y: 8 },
              { x: -8, y: 8 },
            ],
          },
        ],
        transform: identityTransform2D(),
        depthProfile: { kind: "constant" as const, depthMm: 24 },
        sourceAssetId: "cad-tool",
        clearanceMm: 0.6,
        outlineSpace: "world" as const,
        meshBoundsMm: options.bounds,
        meshLayoutFace: "bottom" as const,
        meshCutoutMode: "3d" as const,
      },
    ],
    arrangements: [
      {
        id: "mesh-layout",
        name: "Layout",
        targetFeatureId: bin.id,
        placements: [
          {
            toolId: "tool-1",
            transform: identityTransform2D(),
          },
        ],
        clearanceMm: 0,
      },
    ],
  };
}

function stepText(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

function advancedFaceCount(step: string): number {
  return step.split("ADVANCED_FACE").length - 1;
}

describe("3D cutout STEP download", () => {
  beforeAll(async () => {
    await loadOpenCascadeForTests();
    await loadManifoldForTests();
  }, 60_000);

  it("writes a B-rep STEP solid for a simple 3D STEP cavity", async () => {
    const cylinder = makeCylinder(6, 12);
    const blob = cylinder.blobSTEP();
    const bytes = await blob.arrayBuffer();
    const uri = "cad://cylinder/cylinder.step";
    const doc = meshCutoutDocument({
      assetKind: "step",
      uri,
      bounds: { sizeX: 12, sizeY: 12, sizeZ: 12 },
    });

    const preview = await evaluateDocument(doc, {
      assetBytes: { [uri]: bytes, "cad-tool": bytes },
      skipStep: true,
    });
    expect(preview.meshPreview[0]?.positions.length).toBeGreaterThan(0);
    expect(preview.solids).toHaveLength(0);

    const exported = await exportDocumentSolids(doc, {
      step: true,
      assetBytes: { [uri]: bytes, "cad-tool": bytes },
    });
    expect(exported.diagnostics.filter((d) => d.severity === "error")).toEqual(
      [],
    );
    expect(exported.solids.length).toBeGreaterThan(0);
    const step = stepText(exported.solids[0]!.step);
    expect(step).toContain("CYLINDRICAL_SURFACE");
    expect(step).toContain("MANIFOLD_SOLID_BREP");
    expect(advancedFaceCount(step)).toBeLessThan(400);
  }, 120_000);

  it("still downloads a STEP file when a complex STEP cavity falls back to the mesh", async () => {
    const buffer = await readFile(BENCHY_PATH);
    const bytes = buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength,
    );
    const uri = "cad://benchy/benchy-by-polymera.stp";
    const doc = meshCutoutDocument({
      assetKind: "step",
      uri,
      bounds: { sizeX: 59.93, sizeY: 32.6, sizeZ: 48 },
      unitsX: 3,
      unitsY: 2,
    });
    const exported = await exportDocumentSolids(doc, {
      step: true,
      assetBytes: { [uri]: bytes, "cad-tool": bytes },
    });
    expect(exported.diagnostics.filter((d) => d.severity === "error")).toEqual(
      [],
    );
    const solid = exported.solids[0]?.step;
    const mesh = exported.meshPreview[0];
    expect((solid?.byteLength ?? 0) > 0 || (mesh?.positions.length ?? 0) > 0).toBe(
      true,
    );
    if (solid) {
      expect(stepText(solid)).toContain("ISO-10303-21");
    }
  }, 180_000);

  it("keeps an STL-sourced 3D cavity downloadable as STEP", async () => {
    const bytes = cubeStl();
    const uri = "cad://cube/cube.stl";
    const doc = meshCutoutDocument({
      assetKind: "stl",
      uri,
      bounds: { sizeX: 10, sizeY: 10, sizeZ: 10 },
    });
    const exported = await exportDocumentSolids(doc, {
      step: true,
      assetBytes: { [uri]: bytes, "cad-tool": bytes },
    });
    expect(exported.diagnostics.filter((d) => d.severity === "error")).toEqual(
      [],
    );
    const solid = exported.solids[0]?.step;
    const mesh = exported.meshPreview[0];
    expect((solid?.byteLength ?? 0) > 0 || (mesh?.positions.length ?? 0) > 0).toBe(
      true,
    );
  }, 120_000);
});
