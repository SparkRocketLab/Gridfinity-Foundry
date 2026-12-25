import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  createEmptyDocument,
  identityTransform2D,
} from "@gridfinity-studio/document";
import { buildBinShellFeature } from "@gridfinity-studio/gridfinity";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { configureBaseplate, configureBin, createDocument } from "./design.js";
import { exportDesign } from "./exportDesign.js";
import { writeDocumentFile } from "./files.js";

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "gf-mcp-export-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

function fileIn(name: string): string {
  return path.join(directory, name);
}

function triangleCount(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint32(80, true);
}

function cubeStl(): Uint8Array {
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
  return bytes;
}

describe("export", () => {
  it("refuses a document with nothing to mesh", async () => {
    const documentPath = fileIn("empty.json");
    await writeDocumentFile(
      documentPath,
      createEmptyDocument({ title: "Empty" }),
    );
    await expect(
      exportDesign({ path: documentPath, format: "stl" }),
    ).rejects.toThrow(/No mesh/);
  });

  it("refuses export when a pocket cut fails", async () => {
    const documentPath = fileIn("bad-pocket.json");
    const bin = buildBinShellFeature({
      id: "bin",
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
    });
    await writeDocumentFile(documentPath, {
      ...createEmptyDocument({ title: "Bad pocket" }),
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
    await expect(
      exportDesign({ path: documentPath, format: "stl" }),
    ).rejects.toThrow(/Invalid pocket|Skipped pocket|pocket/i);
  }, 60_000);

  it(
    "writes bin and baseplate STL, STEP, and 3MF bytes",
    async () => {
      const binPath = fileIn("socket-bin.json");
      await createDocument({ path: binPath, kind: "bin", title: "Socket bin" });
      await configureBin({
        path: binPath,
        unitsX: 2,
        unitsY: 1,
        heightUnits: 6,
        magnets: true,
      });

      const binStl = await exportDesign({ path: binPath, format: "stl" });
      const binStlBytes = await readFile(binStl.path);
      expect(binStl.path).toBe(path.join(directory, "bin-2x1x6u.stl"));
      expect(binStl.bytes).toBeGreaterThan(84);
      expect(Buffer.from(binStlBytes.subarray(0, 18)).toString("utf8")).toContain(
        "Gridfinity Foundry",
      );
      expect(triangleCount(binStlBytes)).toBeGreaterThan(0);
      expect(binStl.diagnostics.some((item) => item.severity === "error")).toBe(
        false,
      );

      const binStep = await exportDesign({ path: binPath, format: "step" });
      const binStepText = await readFile(binStep.path, "utf8");
      expect(binStep.path.endsWith(".step")).toBe(true);
      expect(binStepText).toContain("ISO-10303-21");

      const platePath = fileIn("drawer.json");
      await createDocument({ path: platePath, kind: "baseplate" });
      const plateStl = await exportDesign({ path: platePath, format: "stl" });
      const plateStlBytes = await readFile(plateStl.path);
      expect(plateStl.path).toBe(path.join(directory, "baseplate-3x2-42mm.stl"));
      expect(triangleCount(plateStlBytes)).toBeGreaterThan(0);

      const plateStep = await exportDesign({ path: platePath, format: "step" });
      const plateStepText = await readFile(plateStep.path, "utf8");
      expect(plateStepText).toContain("ISO-10303-21");

      const plate3mf = await exportDesign({
        path: platePath,
        format: "bambu-3mf",
        filament: "PLA",
        outputPath: fileIn("drawer.3mf"),
      });
      const plate3mfBytes = await readFile(plate3mf.path);
      expect(plate3mf.path).toBe(fileIn("drawer.3mf"));
      expect(plate3mfBytes[0]).toBe(0x50);
      expect(plate3mfBytes[1]).toBe(0x4b);
      expect(plate3mf.bytes).toBe(plate3mfBytes.byteLength);
    },
    180_000,
  );

  it("writes split-plate zip bytes to a .zip path when outputPath asks for STL", async () => {
    const platePath = fileIn("split-plate.json");
    await createDocument({ path: platePath, kind: "baseplate" });
    await configureBaseplate({
      path: platePath,
      unitsX: 10,
      unitsY: 8,
      splitToBuildPlate: true,
      buildPlateWidthMm: 220,
      buildPlateDepthMm: 220,
    });

    const exported = await exportDesign({
      path: platePath,
      format: "stl",
      outputPath: fileIn("baseplate-10x8-42mm.stl"),
    });
    const bytes = await readFile(exported.path);
    expect(exported.zipped).toBe(true);
    expect(exported.filename.endsWith(".zip")).toBe(true);
    expect(exported.path.endsWith(".zip")).toBe(true);
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  }, 180_000);

  it("writes a SolidCraft bin", async () => {
    const binPath = fileIn("solidcraft-bin.json");
    await createDocument({ path: binPath, kind: "bin", title: "SolidCraft bin" });
    await configureBin({
      path: binPath,
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
    });
    const exported = await exportDesign({
      path: binPath,
      format: "solidcraft",
    });
    const bytes = await readFile(exported.path);
    expect(exported.path.endsWith(".sc")).toBe(true);
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  }, 180_000);

  it("writes a 3D cutout SolidCraft model from a neighboring STL", async () => {
    const stlPath = fileIn("cube.stl");
    await writeFile(stlPath, cubeStl());
    const documentPath = fileIn("mesh-cutout.json");
    const bin = buildBinShellFeature({
      id: "bin",
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      pocketOffsetMm: 2,
    });
    await writeDocumentFile(documentPath, {
      ...createEmptyDocument({ title: "Mesh cutout" }),
      assets: [{ id: "asset-1", kind: "stl", uri: "cube.stl" }],
      features: [bin],
      tools: [
        {
          id: "mesh-1",
          name: "Housing",
          outlines: [
            {
              id: "outline",
              points: [
                { x: -5, y: -5 },
                { x: 5, y: -5 },
                { x: 5, y: 5 },
                { x: -5, y: 5 },
              ],
            },
          ],
          transform: {
            ...identityTransform2D(),
            translation: { x: 40, y: 20 },
          },
          depthProfile: { kind: "constant", depthMm: 24 },
          outlineSpace: "world",
          sourceAssetId: "asset-1",
          meshBoundsMm: { sizeX: 10, sizeY: 10, sizeZ: 10 },
          meshCutoutMode: "3d",
          meshLayoutFace: "bottom",
        },
      ],
    });
    const exported = await exportDesign({
      path: documentPath,
      format: "solidcraft",
    });
    const bytes = await readFile(exported.path);
    expect(exported.path.endsWith(".sc")).toBe(true);
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  }, 180_000);
});
