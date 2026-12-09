import { describe, expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  PEANUT,
  magnetCentersInCell,
  peanutHalfLengthMm,
} from "@gridfinity-studio/gridfinity";
import { buildBaseplateMesh } from "@gridfinity-studio/geometry";
import type { MeshPreview } from "@gridfinity-studio/geometry";
import {
  baseplateExportFilename,
  baseplateStlFilename,
  exportModel,
} from "./index.js";

function peanutBoxMesh(
  id: string,
  label: string,
  heightMm = PEANUT.heightMm,
): MeshPreview {
  const hx = peanutHalfLengthMm();
  const hy = PEANUT.lobeRadiusMm;
  const hz = heightMm;
  const verts = [
    [-hx, -hy, 0],
    [hx, -hy, 0],
    [hx, hy, 0],
    [-hx, hy, 0],
    [-hx, -hy, hz],
    [hx, -hy, hz],
    [hx, hy, hz],
    [-hx, hy, hz],
  ];
  const faces = [
    [0, 1, 2],
    [0, 2, 3],
    [4, 6, 5],
    [4, 7, 6],
    [0, 4, 5],
    [0, 5, 1],
    [1, 5, 6],
    [1, 6, 2],
    [2, 6, 7],
    [2, 7, 3],
    [3, 7, 4],
    [3, 4, 0],
  ];
  const positions = new Float32Array(verts.flat());
  const indices = new Uint32Array(faces.flat());
  return {
    positions,
    indices,
    id,
    label,
    role: "peanut",
  };
}

function attr(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`${name}="([^"]*)"`))?.[1];
}

function objectBlock(modelXml: string, objectId: number): string {
  return (
    modelXml.match(
      new RegExp(`<object\\b[^>]*id="${objectId}"[^>]*>([\\s\\S]*?)</object>`),
    )?.[1] ?? ""
  );
}

function meshWorldBounds(
  modelXml: string,
  objectId: number,
): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
} {
  const parent = objectBlock(modelXml, objectId);
  const meshId = Number(
    parent.match(/<component\b[^>]*objectid="(\d+)"/)?.[1] ?? objectId,
  );
  const block = objectBlock(modelXml, meshId);
  const itemTag =
    modelXml.match(
      new RegExp(`<item\\b[^>]*objectid="${objectId}"[^>]*/>`),
    )?.[0] ??
    modelXml.match(
      new RegExp(`<item\\b[^>]*objectid="${objectId}"[^>]*>`),
    )?.[0] ??
    "";
  const transform = attr(itemTag, "transform")?.split(/\s+/).map(Number) ?? [];
  const tx = transform[9] ?? 0;
  const ty = transform[10] ?? 0;
  const tz = transform[11] ?? 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const vertex of block.matchAll(
    /<vertex\b[^>]*\bx="([^"]+)"[^>]*\by="([^"]+)"[^>]*\bz="([^"]+)"/g,
  )) {
    const x = Number(vertex[1]) + tx;
    const y = Number(vertex[2]) + ty;
    const z = Number(vertex[3]) + tz;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

function namedObjectIds(modelXml: string): Map<string, number> {
  const ids = new Map<string, number>();
  for (const match of modelXml.matchAll(/<object\b([^>]*)>/g)) {
    const tag = match[1] ?? "";
    const id = Number(attr(tag, "id"));
    const name = attr(tag, "name");
    if (Number.isFinite(id) && name) {
      ids.set(name, id);
    }
  }
  return ids;
}

function plateObjectIds(configXml: string): number[][] {
  return [...configXml.matchAll(/<plate>([\s\S]*?)<\/plate>/g)].map((plate) =>
    [...plate[1]!.matchAll(/key="object_id"\s+value="(\d+)"/g)].map((id) =>
      Number(id[1]),
    ),
  );
}

function aabbOverlap(
  a: { minX: number; maxX: number; minY: number; maxY: number },
  b: { minX: number; maxX: number; minY: number; maxY: number },
): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
}

describe("exportModel stl", () => {
  it("writes a binary STL with the triangle count header", async () => {
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [mesh],
      },
      "stl",
      { filename: baseplateStlFilename(1, 1, 42) },
    );

    expect(result.filename).toBe("baseplate-1x1-42mm.stl");
    expect(result.bytes.byteLength).toBeGreaterThan(84);
    const view = new DataView(
      result.bytes.buffer,
      result.bytes.byteOffset,
      result.bytes.byteLength,
    );
    const triCount = view.getUint32(80, true);
    expect(triCount).toBeGreaterThan(0);
    expect(result.bytes.byteLength).toBe(84 + triCount * 50);
  });

  it("zips multiple segment meshes into separate STLs", async () => {
    const a = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const b = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [
          { ...a, label: "segment-0-0-1x1", role: "baseplate-segment" },
          { ...b, label: "segment-0-1-1x1", role: "baseplate-segment" },
        ],
      },
      "stl",
      { filename: "baseplate-2x1-42mm.zip" },
    );

    expect(result.mimeType).toBe("application/zip");
    expect(result.filename).toBe("baseplate-2x1-42mm.zip");
    expect(result.bytes.byteLength).toBeGreaterThan(100);
  });
});

describe("exportModel step", () => {
  it("writes a STEP file for a single mesh", async () => {
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [{ ...mesh, label: "segment-0-0-1x1" }],
      },
      "step",
      { filename: baseplateExportFilename(1, 1, 42, false, "step") },
    );

    expect(result.filename).toBe("baseplate-1x1-42mm.step");
    expect(result.mimeType).toBe("application/step");
    const text = new TextDecoder().decode(result.bytes);
    expect(text).toContain("ISO-10303-21;");
    expect(text).toContain("MANIFOLD_SOLID_BREP");
    expect(text).toContain("END-ISO-10303-21;");
  });

  it("zips multiple meshes into separate STEP files", async () => {
    const a = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const b = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [
          { ...a, label: "segment-0-0-1x1", role: "baseplate-segment" },
          { ...b, label: "peanut-1", role: "peanut" },
        ],
      },
      "step",
      { filename: "baseplate-2x1-42mm.zip" },
    );

    expect(result.mimeType).toBe("application/zip");
    expect(result.filename).toBe("baseplate-2x1-42mm.zip");
    expect(result.bytes.byteLength).toBeGreaterThan(100);
  });

  it("uses B-rep STEP bytes when the evaluation includes a solid", async () => {
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const step = new TextEncoder().encode(
      "ISO-10303-21;OPENCASCADE-SOLID;END-ISO-10303-21;",
    );
    const result = await exportModel(
      {
        solids: [
          { id: "insert-1", label: "insert-2x1x6", role: "insert", step },
        ],
        curves: [],
        diagnostics: [],
        meshPreview: [
          { ...mesh, id: "insert-1", label: "insert-2x1x6", role: "insert" },
        ],
      },
      "step",
      { filename: "insert-2x1x6u.step" },
    );
    expect(new TextDecoder().decode(result.bytes)).toContain("OPENCASCADE-SOLID");
  });
});

describe("exportModel bambu-3mf", () => {
  it("keeps generic 3mf unimplemented", async () => {
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    await expect(
      exportModel(
        {
          solids: [],
          curves: [],
          diagnostics: [],
          meshPreview: [mesh],
        },
        "3mf",
      ),
    ).rejects.toThrow(/not implemented/i);
  });

  it("writes a single-plate Bambu 3MF with a bambu filename", async () => {
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [
          {
            ...mesh,
            id: "seg-0-0",
            label: "segment-0-0-1x1",
            role: "baseplate-segment",
          },
        ],
      },
      "bambu-3mf",
      { filename: baseplateExportFilename(1, 1, 42, false, "bambu-3mf") },
    );

    expect(result.format).toBe("bambu-3mf");
    expect(result.mimeType).toBe("model/3mf");
    expect(result.filename).toBe("baseplate-1x1-42mm-bambu.3mf");
    expect(baseplateExportFilename(2, 1, 42, true, "bambu-3mf")).toBe(
      "baseplate-2x1-42mm-bambu.3mf",
    );

    const files = unzipSync(result.bytes);
    const names = Object.keys(files);
    expect(names).toContain("Metadata/model_settings.config");
    expect(names).toContain("Metadata/project_settings.config");
    expect(names).toContain("3D/3dmodel.model");
    const project = JSON.parse(
      strFromU8(files["Metadata/project_settings.config"]!),
    ) as {
      name?: string;
      filament_colour?: string[];
      printer_model?: string;
    };
    expect(project.name).toBe("project_settings");
    expect(project.printer_model).toBe("Bambu Lab X1 Carbon");
    expect(project.filament_colour?.length).toBeGreaterThan(0);
    expect(names.some((name) => /Slic3r_PE/i.test(name))).toBe(false);

    const model = strFromU8(files["3D/3dmodel.model"]!);
    const config = strFromU8(files["Metadata/model_settings.config"]!);
    expect(plateObjectIds(config)).toHaveLength(1);
    expect(model).toMatch(
      /<metadata name="Application">BambuStudio-/,
    );
    expect(model).toContain('name="BambuStudio:3mfVersion"');
    const vertexCount = model.match(/<vertex\b/g)?.length ?? 0;
    const triangleCount = model.match(/<triangle\b/g)?.length ?? 0;
    expect(triangleCount).toBeGreaterThan(0);
    expect(vertexCount).toBeLessThan(triangleCount * 3);
  });

  it("puts each segment on its own plate and nests peanuts in the first segment", async () => {
    const a = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const b = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [
          {
            ...a,
            id: "seg-0-0",
            label: "segment-0-0-1x1",
            role: "baseplate-segment",
          },
          {
            ...b,
            id: "seg-0-1",
            label: "segment-0-1-1x1",
            role: "baseplate-segment",
          },
          peanutBoxMesh("peanut-0", "peanut-1"),
          peanutBoxMesh("peanut-1", "peanut-2"),
        ],
      },
      "bambu-3mf",
      { filename: baseplateExportFilename(2, 1, 42, true, "bambu-3mf") },
    );

    expect(result.filename).toBe("baseplate-2x1-42mm-bambu.3mf");
    const files = unzipSync(result.bytes);
    const model = strFromU8(files["3D/3dmodel.model"]!);
    const config = strFromU8(files["Metadata/model_settings.config"]!);
    const ids = namedObjectIds(model);
    const plates = plateObjectIds(config);

    expect(plates).toHaveLength(2);
    expect(plates[0]).toEqual(
      expect.arrayContaining([
        ids.get("segment-0-0-1x1"),
        ids.get("peanut-1"),
        ids.get("peanut-2"),
      ]),
    );
    expect(plates[0]).toHaveLength(3);
    expect(plates[1]).toEqual([ids.get("segment-0-1-1x1")]);

    const first = meshWorldBounds(model, ids.get("segment-0-0-1x1")!);
    const second = meshWorldBounds(model, ids.get("segment-0-1-1x1")!);
    const stride = 256 * 1.2;
    expect(first.minX).toBeGreaterThanOrEqual(0);
    expect(first.maxX).toBeLessThanOrEqual(256);
    expect(first.minY).toBeGreaterThanOrEqual(0);
    expect(first.maxY).toBeLessThanOrEqual(256);
    expect(second.minX - first.minX).toBeCloseTo(stride, 5);
    expect(second.minY - first.minY).toBeCloseTo(0, 5);
    const wallInset =
      GRIDFINITY.socketBigTaperMm + GRIDFINITY.binClearanceMm / 2;
    const cellCx = (first.minX + first.maxX) / 2;
    const cellCy = (first.minY + first.maxY) / 2;
    const firstPeanut = meshWorldBounds(model, ids.get("peanut-1")!);
    expect((firstPeanut.minX + firstPeanut.maxX) / 2).toBeCloseTo(cellCx, 5);
    expect((firstPeanut.minY + firstPeanut.maxY) / 2).toBeCloseTo(cellCy, 5);
    for (const name of ["peanut-1", "peanut-2"]) {
      const peanut = meshWorldBounds(model, ids.get(name)!);
      expect(peanut.minX).toBeGreaterThanOrEqual(first.minX + wallInset - 1e-3);
      expect(peanut.maxX).toBeLessThanOrEqual(first.maxX - wallInset + 1e-3);
      expect(peanut.minY).toBeGreaterThanOrEqual(first.minY + wallInset - 1e-3);
      expect(peanut.maxY).toBeLessThanOrEqual(first.maxY - wallInset + 1e-3);
      expect(peanut.maxZ - peanut.minZ).toBeCloseTo(first.maxZ - first.minZ, 5);
    }
  });

  it("nests peanuts in true cell centers when the plate has spacers", async () => {
    const pitch = 42;
    const west = 18;
    const south = 12;
    const plate = buildBaseplateMesh({
      columns: 2,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: true,
      spacers: { westMm: west, eastMm: 0, southMm: south, northMm: 0 },
    });
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [
          {
            ...plate,
            id: "seg-0-0",
            label: "segment-0-0-2x1",
            role: "baseplate-segment",
            grid: {
              columns: 2,
              rows: 1,
              pitchMm: pitch,
              originX: west,
              originY: south,
            },
          },
          peanutBoxMesh("peanut-0", "peanut-1"),
        ],
      },
      "bambu-3mf",
    );

    const files = unzipSync(result.bytes);
    const model = strFromU8(files["3D/3dmodel.model"]!);
    const ids = namedObjectIds(model);
    const first = meshWorldBounds(model, ids.get("segment-0-0-2x1")!);
    const peanut = meshWorldBounds(model, ids.get("peanut-1")!);
    expect((peanut.minX + peanut.maxX) / 2).toBeCloseTo(
      first.minX + west + pitch / 2,
      5,
    );
    expect((peanut.minY + peanut.maxY) / 2).toBeCloseTo(
      first.minY + south + pitch / 2,
      5,
    );
  });

  it("places four plates on Bambu's PartPlate grid", async () => {
    const cell = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const labels = [
      "segment-0-0-1x1",
      "segment-0-1-1x1",
      "segment-1-0-1x1",
      "segment-1-1-1x1",
    ];
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: labels.map((label, index) => ({
          ...cell,
          id: `seg-${index}`,
          label,
          role: "baseplate-segment" as const,
        })),
      },
      "bambu-3mf",
    );

    const files = unzipSync(result.bytes);
    const model = strFromU8(files["3D/3dmodel.model"]!);
    const ids = namedObjectIds(model);
    const bounds = labels.map((label) => meshWorldBounds(model, ids.get(label)!));
    const stride = 256 * 1.2;
    expect(bounds[1]!.minX - bounds[0]!.minX).toBeCloseTo(stride, 5);
    expect(bounds[1]!.minY - bounds[0]!.minY).toBeCloseTo(0, 5);
    expect(bounds[2]!.minX - bounds[0]!.minX).toBeCloseTo(0, 5);
    expect(bounds[2]!.minY - bounds[0]!.minY).toBeCloseTo(-stride, 5);
    expect(bounds[3]!.minX - bounds[0]!.minX).toBeCloseTo(stride, 5);
    expect(bounds[3]!.minY - bounds[0]!.minY).toBeCloseTo(-stride, 5);
  });

  it("uses an H2S bed when a segment is larger than X1 Carbon", async () => {
    const w = 252;
    const d = 294;
    const h = 5;
    const verts = [
      [0, 0, 0],
      [w, 0, 0],
      [w, d, 0],
      [0, d, 0],
      [0, 0, h],
      [w, 0, h],
      [w, d, h],
      [0, d, h],
    ];
    const faces = [
      [0, 1, 2],
      [0, 2, 3],
      [4, 6, 5],
      [4, 7, 6],
      [0, 4, 5],
      [0, 5, 1],
      [1, 5, 6],
      [1, 6, 2],
      [2, 6, 7],
      [2, 7, 3],
      [3, 7, 4],
      [3, 4, 0],
    ];
    const mesh: MeshPreview = {
      positions: new Float32Array(verts.flat()),
      indices: new Uint32Array(faces.flat()),
      id: "seg-0-0",
      label: "segment-0-0-6x7",
      role: "baseplate-segment",
    };
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [mesh],
      },
      "bambu-3mf",
    );

    const files = unzipSync(result.bytes);
    const project = JSON.parse(
      strFromU8(files["Metadata/project_settings.config"]!),
    ) as { printer_model?: string; printable_area?: string[] };
    expect(project.printer_model).toBe("Bambu Lab H2S");
    expect(project.printable_area).toEqual(["0x0", "340x0", "340x320", "0x320"]);

    const model = strFromU8(files["3D/3dmodel.model"]!);
    const ids = namedObjectIds(model);
    const bounds = meshWorldBounds(model, ids.get("segment-0-0-6x7")!);
    expect(bounds.minX).toBeGreaterThanOrEqual(0);
    expect(bounds.maxX).toBeLessThanOrEqual(340);
    expect(bounds.minY).toBeGreaterThanOrEqual(0);
    expect(bounds.maxY).toBeLessThanOrEqual(320);
  });

  it("keeps nested peanuts off magnet corner pads", async () => {
    const plate = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: true,
    });
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [
          {
            ...plate,
            id: "seg-0-0",
            label: "segment-0-0-1x1",
            role: "baseplate-segment",
          },
          peanutBoxMesh("peanut-0", "peanut-1"),
          peanutBoxMesh("peanut-1", "peanut-2"),
        ],
      },
      "bambu-3mf",
    );

    const files = unzipSync(result.bytes);
    const model = strFromU8(files["3D/3dmodel.model"]!);
    const ids = namedObjectIds(model);
    const first = meshWorldBounds(model, ids.get("segment-0-0-1x1")!);
    const cx = (first.minX + first.maxX) / 2;
    const cy = (first.minY + first.maxY) / 2;
    const padHalf = GRIDFINITY.cornerPadSizeMm / 2;
    const pads = magnetCentersInCell().map((offset) => ({
      minX: cx + offset.x - padHalf,
      maxX: cx + offset.x + padHalf,
      minY: cy + offset.y - padHalf,
      maxY: cy + offset.y + padHalf,
    }));

    for (const name of ["peanut-1", "peanut-2"]) {
      const peanut = meshWorldBounds(model, ids.get(name)!);
      for (const pad of pads) {
        expect(aabbOverlap(peanut, pad)).toBe(false);
      }
    }
  });
});
