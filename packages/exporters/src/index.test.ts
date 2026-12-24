import { describe, expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import {
  PEANUT,
  peanutMaleHalfLengthMm,
  peanutMaleLobeRadiusMm,
} from "@gridfinity-studio/gridfinity";
import { buildBaseplateMesh } from "@gridfinity-studio/geometry";
import type { MeshPreview } from "@gridfinity-studio/geometry";
import {
  baseplateExportFilename,
  baseplateStlFilename,
  binExportFilename,
  exportMeshesStlBundle,
  exportModel,
  insertExportFilename,
  SUPPORTED_EXPORT_FORMATS,
} from "./index.js";

function peanutStripBoxMesh(
  id: string,
  label: string,
  widthMm = 40,
  depthMm = 8,
  heightMm = PEANUT.heightMm + PEANUT.raftThicknessMm,
): MeshPreview {
  const verts = [
    [0, 0, 0],
    [widthMm, 0, 0],
    [widthMm, depthMm, 0],
    [0, depthMm, 0],
    [0, 0, heightMm],
    [widthMm, 0, heightMm],
    [widthMm, depthMm, heightMm],
    [0, depthMm, heightMm],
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
  return {
    positions: new Float32Array(verts.flat()),
    indices: new Uint32Array(faces.flat()),
    id,
    label,
    role: "peanut",
  };
}

function peanutBoxMesh(
  id: string,
  label: string,
  heightMm = PEANUT.heightMm,
): MeshPreview {
  const hx = peanutMaleHalfLengthMm();
  const hy = peanutMaleLobeRadiusMm();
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

describe("SUPPORTED_EXPORT_FORMATS", () => {
  it("lists only formats exportModel can write", () => {
    expect(SUPPORTED_EXPORT_FORMATS).toEqual([
      "stl",
      "bambu-3mf",
      "prusa-3mf",
      "step",
      "solidcraft",
    ]);
  });
});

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
      filament_type?: string[];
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
    expect(project.filament_type).toEqual(["PLA"]);
  });

  it("writes the chosen filament into Bambu and Prusa 3MF", async () => {
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const evaluation = {
      solids: [],
      curves: [],
      diagnostics: [],
      meshPreview: [
        {
          ...mesh,
          id: "seg-0-0",
          label: "segment-0-0-1x1",
          role: "baseplate-segment" as const,
        },
      ],
    };
    const bambu = await exportModel(evaluation, "bambu-3mf", { filament: "PETG" });
    const bambuFiles = unzipSync(bambu.bytes);
    const bambuProject = JSON.parse(
      strFromU8(bambuFiles["Metadata/project_settings.config"]!),
    ) as { filament_type?: string[]; filament_settings_id?: string[] };
    expect(bambuProject.filament_type).toEqual(["PETG"]);
    expect(bambuProject.filament_settings_id).toEqual(["Generic PETG"]);

    const prusa = await exportModel(evaluation, "prusa-3mf", { filament: "PETG" });
    const prusaFiles = unzipSync(prusa.bytes);
    const config = strFromU8(prusaFiles["Metadata/Slic3r_PE.config"]!);
    expect(config).toContain("; filament_type = PETG");
  });

  it("puts each segment on its own plate and packs a peanut raft on the first", async () => {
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
          peanutStripBoxMesh("peanut-0", "peanut-strip-2"),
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
        ids.get("peanut-strip-2"),
      ]),
    );
    expect(plates[0]).toHaveLength(2);
    expect(plates[1]).toEqual([ids.get("segment-0-1-1x1")]);

    const first = meshWorldBounds(model, ids.get("segment-0-0-1x1")!);
    const second = meshWorldBounds(model, ids.get("segment-0-1-1x1")!);
    const strip = meshWorldBounds(model, ids.get("peanut-strip-2")!);
    const stride = 256 * 1.2;
    expect(first.minX).toBeGreaterThanOrEqual(0);
    expect(first.maxX).toBeLessThanOrEqual(256);
    expect(first.minY).toBeGreaterThanOrEqual(0);
    expect(first.maxY).toBeLessThanOrEqual(256);
    expect(second.minX - first.minX).toBeCloseTo(stride, 5);
    expect(first.minY).toBeGreaterThan(second.minY);
    expect(aabbOverlap(first, strip)).toBe(false);
    expect(strip.maxY).toBeLessThanOrEqual(first.minY + 1e-3);
  });

  it("shifts a plate off-center so peanuts sit below it on the same plate", async () => {
    const plate = peanutStripBoxMesh(
      "seg-0-0",
      "segment-0-0-5x5",
      220,
      220,
      4.65,
    );
    const strip = peanutStripBoxMesh("peanut-0", "peanut-strip-4", 40, 20, 4.65);
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [{ ...plate, role: "baseplate-segment" }, strip],
      },
      "bambu-3mf",
    );

    const files = unzipSync(result.bytes);
    const model = strFromU8(files["3D/3dmodel.model"]!);
    const config = strFromU8(files["Metadata/model_settings.config"]!);
    const ids = namedObjectIds(model);
    const plates = plateObjectIds(config);
    const plateBounds = meshWorldBounds(model, ids.get("segment-0-0-5x5")!);
    const stripBounds = meshWorldBounds(model, ids.get("peanut-strip-4")!);

    expect(plates).toHaveLength(1);
    expect(plates[0]).toHaveLength(2);
    expect(aabbOverlap(plateBounds, stripBounds)).toBe(false);
    expect(stripBounds.maxY).toBeLessThanOrEqual(plateBounds.minY + 1e-3);
    expect(plateBounds.minY).toBeGreaterThan((256 - 220) / 2 + 1);
    expect(plateBounds.maxY).toBeLessThanOrEqual(256);
    expect(stripBounds.minY).toBeGreaterThanOrEqual(0);
  });

  it("keeps peanuts on a separate plate when they still do not fit after a shift", async () => {
    const plate = peanutStripBoxMesh(
      "seg-0-0",
      "segment-0-0-6x6",
      250,
      250,
      4.65,
    );
    const strip = peanutStripBoxMesh("peanut-0", "peanut-strip-4", 40, 20, 4.65);
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [{ ...plate, role: "baseplate-segment" }, strip],
      },
      "bambu-3mf",
    );

    const files = unzipSync(result.bytes);
    const model = strFromU8(files["3D/3dmodel.model"]!);
    const config = strFromU8(files["Metadata/model_settings.config"]!);
    const ids = namedObjectIds(model);
    const plates = plateObjectIds(config);
    const plateBounds = meshWorldBounds(model, ids.get("segment-0-0-6x6")!);
    const stripBounds = meshWorldBounds(model, ids.get("peanut-strip-4")!);

    expect(plates).toHaveLength(2);
    expect(plates[0]).toEqual([ids.get("segment-0-0-6x6")]);
    expect(plates[1]).toEqual([ids.get("peanut-strip-4")]);
    expect(aabbOverlap(plateBounds, stripBounds)).toBe(false);
    expect(stripBounds.minX).toBeGreaterThan(plateBounds.maxX);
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

  it("rotates a part that only fits the bed after a 90 degree turn", async () => {
    const tall = peanutStripBoxMesh("tall", "segment-0-0-5x8", 210, 336, 4.65);
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [{ ...tall, role: "baseplate-segment" }],
      },
      "bambu-3mf",
    );

    const files = unzipSync(result.bytes);
    const model = strFromU8(files["3D/3dmodel.model"]!);
    const ids = namedObjectIds(model);
    const bounds = meshWorldBounds(model, ids.get("segment-0-0-5x8")!);
    expect(bounds.maxX - bounds.minX).toBeCloseTo(336, 5);
    expect(bounds.maxY - bounds.minY).toBeCloseTo(210, 5);
    expect(bounds.maxX).toBeLessThanOrEqual(340);
    expect(bounds.maxY).toBeLessThanOrEqual(320);
  });
});

describe("exportModel prusa-3mf", () => {
  it("writes a PrusaSlicer 3MF with split segments on inferred beds", async () => {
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
          peanutStripBoxMesh("peanut-0", "peanut-strip-2"),
        ],
      },
      "prusa-3mf",
      { filename: baseplateExportFilename(2, 1, 42, true, "prusa-3mf") },
    );

    expect(result.format).toBe("prusa-3mf");
    expect(result.mimeType).toBe("model/3mf");
    expect(result.filename).toBe("baseplate-2x1-42mm-prusa.3mf");
    expect(baseplateExportFilename(1, 1, 42, false, "prusa-3mf")).toBe(
      "baseplate-1x1-42mm-prusa.3mf",
    );

    const files = unzipSync(result.bytes);
    const names = Object.keys(files);
    expect(names).toContain("3D/3dmodel.model");
    expect(names).toContain("Metadata/Slic3r_PE.config");
    expect(names).toContain("Metadata/Slic3r_PE_model.config");
    expect(names.some((name) => /BambuStudio|project_settings/i.test(name))).toBe(
      false,
    );

    const model = strFromU8(files["3D/3dmodel.model"]!);
    const printConfig = strFromU8(files["Metadata/Slic3r_PE.config"]!);
    const modelConfig = strFromU8(files["Metadata/Slic3r_PE_model.config"]!);
    expect(model).toContain("xmlns:slic3rpe=");
    expect(model).toContain("slic3rpe:Version3mf");
    expect(model).toMatch(/<metadata name="Application">PrusaSlicer-/);
    expect(printConfig).toMatch(/printer_model\s*=\s*MK4/);
    expect(printConfig).toMatch(/bed_shape\s*=\s*0x0,250x0,250x210,0x210/);
    expect(modelConfig).toContain('key="name" value="segment-0-0-1x1"');
    expect(modelConfig).toContain('key="name" value="peanut-strip-2"');

    const ids = namedObjectIds(model);
    const first = meshWorldBounds(model, ids.get("segment-0-0-1x1")!);
    const second = meshWorldBounds(model, ids.get("segment-0-1-1x1")!);
    const strip = meshWorldBounds(model, ids.get("peanut-strip-2")!);
    const gap = Math.min(100, Math.hypot(250, 210) * 0.3);
    expect(second.minX - first.minX).toBeCloseTo(250 + gap, 5);
    expect(aabbOverlap(first, strip)).toBe(false);
    expect(strip.maxY).toBeLessThanOrEqual(first.minY + 1e-3);
    expect(first.minY).toBeGreaterThan(second.minY);
  });

  it("uses an XL bed when a segment is larger than MK4", async () => {
    const mesh = peanutStripBoxMesh(
      "seg-0-0",
      "segment-0-0-6x6",
      252,
      252,
      4.65,
    );
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [{ ...mesh, role: "baseplate-segment" }],
      },
      "prusa-3mf",
    );

    const files = unzipSync(result.bytes);
    const printConfig = strFromU8(files["Metadata/Slic3r_PE.config"]!);
    expect(printConfig).toMatch(/printer_model\s*=\s*XL/);
    expect(printConfig).toMatch(/bed_shape\s*=\s*0x0,360x0,360x360,0x360/);

    const model = strFromU8(files["3D/3dmodel.model"]!);
    const ids = namedObjectIds(model);
    const bounds = meshWorldBounds(model, ids.get("segment-0-0-6x6")!);
    expect(bounds.minX).toBeGreaterThanOrEqual(0);
    expect(bounds.maxX).toBeLessThanOrEqual(360);
    expect(bounds.minY).toBeGreaterThanOrEqual(0);
    expect(bounds.maxY).toBeLessThanOrEqual(360);
  });

  it("shifts a Prusa plate off-center so peanuts sit below it", async () => {
    const plate = peanutStripBoxMesh(
      "seg-0-0",
      "segment-0-0-5x4",
      200,
      180,
      4.65,
    );
    const strip = peanutStripBoxMesh("peanut-0", "peanut-strip-4", 40, 20, 4.65);
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [{ ...plate, role: "baseplate-segment" }, strip],
      },
      "prusa-3mf",
    );

    const files = unzipSync(result.bytes);
    const model = strFromU8(files["3D/3dmodel.model"]!);
    const ids = namedObjectIds(model);
    const plateBounds = meshWorldBounds(model, ids.get("segment-0-0-5x4")!);
    const stripBounds = meshWorldBounds(model, ids.get("peanut-strip-4")!);
    expect(aabbOverlap(plateBounds, stripBounds)).toBe(false);
    expect(stripBounds.maxY).toBeLessThanOrEqual(plateBounds.minY + 1e-3);
    expect(plateBounds.minY).toBeGreaterThan((210 - 180) / 2 + 1);
    expect(plateBounds.maxY).toBeLessThanOrEqual(210);
    expect(stripBounds.minY).toBeGreaterThanOrEqual(0);
  });
});

describe("exportModel bin 3mf", () => {
  function shiftedBin(label: string): MeshPreview {
    const mesh = peanutStripBoxMesh("bin-1", label, 83.5, 41.5, 42);
    const positions = new Float32Array(mesh.positions);
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] = positions[i]! + 120;
      positions[i + 1] = positions[i + 1]! + 40;
      positions[i + 2] = positions[i + 2]! + 12;
    }
    return { ...mesh, positions, role: "bin" };
  }

  it("names Bambu and Prusa bin files", () => {
    expect(binExportFilename(2, 1, 6, "bambu-3mf")).toBe("bin-2x1x6u-bambu.3mf");
    expect(binExportFilename(2, 1, 6, "prusa-3mf")).toBe("bin-2x1x6u-prusa.3mf");
    expect(binExportFilename(1, 2, 3.5, "stl")).toBe("bin-1x2x3.5u.stl");
    expect(binExportFilename(1, 1, 6, "step")).toBe("bin-1x1x6u.step");
  });

  it("writes a Bambu Studio 3MF with the bin on the bed", async () => {
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [shiftedBin("bin-2x1x6")],
      },
      "bambu-3mf",
      {
        filename: binExportFilename(2, 1, 6, "bambu-3mf"),
        filament: "PETG",
      },
    );

    expect(result.filename).toBe("bin-2x1x6u-bambu.3mf");
    expect(result.mimeType).toBe("model/3mf");

    const files = unzipSync(result.bytes);
    const project = JSON.parse(
      strFromU8(files["Metadata/project_settings.config"]!),
    ) as { printer_model?: string; filament_type?: string[] };
    expect(project.printer_model).toBe("Bambu Lab X1 Carbon");
    expect(project.filament_type).toEqual(["PETG"]);

    const model = strFromU8(files["3D/3dmodel.model"]!);
    const bounds = meshWorldBounds(model, namedObjectIds(model).get("bin-2x1x6")!);
    expect(bounds.minZ).toBeCloseTo(0, 5);
    expect(bounds.maxZ).toBeCloseTo(42, 5);
    expect(bounds.maxX - bounds.minX).toBeCloseTo(83.5, 5);
    expect(bounds.maxY - bounds.minY).toBeCloseTo(41.5, 5);
    expect(bounds.minX).toBeCloseTo((256 - 83.5) / 2, 5);
    expect(bounds.minY).toBeCloseTo((256 - 41.5) / 2, 5);
  });

  it("writes a PrusaSlicer 3MF titled as a bin", async () => {
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [shiftedBin("bin-2x1x6")],
      },
      "prusa-3mf",
      {
        filename: binExportFilename(2, 1, 6, "prusa-3mf"),
        filament: "PETG",
      },
    );

    expect(result.filename).toBe("bin-2x1x6u-prusa.3mf");

    const files = unzipSync(result.bytes);
    const model = strFromU8(files["3D/3dmodel.model"]!);
    const printConfig = strFromU8(files["Metadata/Slic3r_PE.config"]!);
    expect(model).toContain('<metadata name="Title">bin</metadata>');
    expect(model).toContain('<metadata name="Description">bin</metadata>');
    expect(printConfig).toMatch(/printer_model\s*=\s*MK4/);
    expect(printConfig).toMatch(/filament_type\s*=\s*PETG/);

    const bounds = meshWorldBounds(model, namedObjectIds(model).get("bin-2x1x6")!);
    expect(bounds.minZ).toBeCloseTo(0, 5);
    expect(bounds.maxZ).toBeCloseTo(42, 5);
    expect(bounds.maxX - bounds.minX).toBeCloseTo(83.5, 5);
    expect(bounds.maxY - bounds.minY).toBeCloseTo(41.5, 5);
    expect(bounds.minX).toBeCloseTo((250 - 83.5) / 2, 5);
    expect(bounds.minY).toBeCloseTo((210 - 41.5) / 2, 5);
  });
});

describe("exportModel insert 3mf", () => {
  function shiftedInsert(label: string): MeshPreview {
    const mesh = peanutStripBoxMesh("insert-1", label, 83.5, 41.5, 42);
    const positions = new Float32Array(mesh.positions);
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] = positions[i]! + 30;
      positions[i + 1] = positions[i + 1]! + 10;
      positions[i + 2] = positions[i + 2]! + 8;
    }
    return { ...mesh, positions, role: "insert" };
  }

  it("names Bambu and Prusa insert files", () => {
    expect(insertExportFilename(2, 1, 6, "bambu-3mf")).toBe(
      "insert-2x1x6u-bambu.3mf",
    );
    expect(insertExportFilename(2, 1, 6, "prusa-3mf")).toBe(
      "insert-2x1x6u-prusa.3mf",
    );
    expect(insertExportFilename(2, 1, 6, "step")).toBe("insert-2x1x6u.step");
    expect(insertExportFilename(2, 1, 6, "stl")).toBe("insert-2x1x6u.stl");
  });

  it("writes a Bambu Studio 3MF with the insert on the bed", async () => {
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [shiftedInsert("insert-2x1x6")],
      },
      "bambu-3mf",
      {
        filename: insertExportFilename(2, 1, 6, "bambu-3mf"),
        filament: "PLA",
      },
    );
    expect(result.filename).toBe("insert-2x1x6u-bambu.3mf");
    const files = unzipSync(result.bytes);
    const project = JSON.parse(
      strFromU8(files["Metadata/project_settings.config"]!),
    ) as { printer_model?: string };
    expect(project.printer_model).toBe("Bambu Lab X1 Carbon");
    const model = strFromU8(files["3D/3dmodel.model"]!);
    const bounds = meshWorldBounds(
      model,
      namedObjectIds(model).get("insert-2x1x6")!,
    );
    expect(bounds.minZ).toBeCloseTo(0, 5);
    expect(bounds.maxZ).toBeCloseTo(42, 5);
    expect(bounds.minX).toBeCloseTo((256 - 83.5) / 2, 5);
    expect(bounds.minY).toBeCloseTo((256 - 41.5) / 2, 5);
  });

  it("writes a PrusaSlicer 3MF titled as an insert", async () => {
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [shiftedInsert("insert-2x1x6")],
      },
      "prusa-3mf",
      { filename: insertExportFilename(2, 1, 6, "prusa-3mf") },
    );
    const model = strFromU8(unzipSync(result.bytes)["3D/3dmodel.model"]!);
    expect(model).toContain('<metadata name="Title">insert</metadata>');
    expect(model).toContain('<metadata name="Description">insert</metadata>');
  });
});

describe("exportModel 3mf colors", () => {
  function pocketedInsert(): MeshPreview {
    const positions = new Float32Array([
      // Top rim, near max Z, stays the base color.
      0, 0, 20, 10, 0, 20, 0, 10, 20,
      // Pocket floor, painted with the insert color.
      1, 1, 5, 9, 1, 5, 1, 9, 5,
      // Side wall, stays the base color.
      0, 0, 5, 0, 0, 20, 0, 10, 20,
    ]);
    const normals = new Float32Array([
      0, 0, 1, 0, 0, 1, 0, 0, 1,
      0, 0, 1, 0, 0, 1, 0, 0, 1,
      -1, 0, 0, -1, 0, 0, -1, 0, 0,
    ]);
    return {
      id: "insert-1",
      label: "insert-1x1x3",
      role: "insert",
      positions,
      normals,
    };
  }

  it("leaves Bambu 3MF bodies unpainted in the base color and paints only cutout floors", async () => {
    const plate = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [
          {
            ...buildBaseplateMesh({
              columns: 1,
              rows: 1,
              profile: DEFAULT_GRIDFINITY_PROFILE,
            }),
            id: "seg-0-0",
            label: "segment-0-0-1x1",
            role: "baseplate-segment",
          },
        ],
      },
      "bambu-3mf",
      { baseColor: "#112233", insertColor: "#aabbcc" },
    );
    const plateFiles = unzipSync(plate.bytes);
    const plateProject = JSON.parse(
      strFromU8(plateFiles["Metadata/project_settings.config"]!),
    ) as { filament_colour?: string[] };
    const plateModel = strFromU8(plateFiles["3D/3dmodel.model"]!);
    expect(plateProject.filament_colour).toEqual(["#112233"]);
    expect(plateModel).not.toContain("paint_color=");

    const insert = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [pocketedInsert()],
      },
      "bambu-3mf",
      { baseColor: "#112233", insertColor: "#aabbcc" },
    );
    const insertFiles = unzipSync(insert.bytes);
    const insertProject = JSON.parse(
      strFromU8(insertFiles["Metadata/project_settings.config"]!),
    ) as { filament_colour?: string[]; filament_type?: string[] };
    const insertModel = strFromU8(insertFiles["3D/3dmodel.model"]!);
    expect(insertProject.filament_colour).toEqual(["#112233", "#aabbcc"]);
    expect(insertProject.filament_type).toEqual(["PLA", "PLA"]);
    expect(insertModel).toContain('paint_color="8"');
    expect(insertModel).not.toContain('paint_color="4"');
    expect(insertModel.match(/paint_color="8"/g)).toHaveLength(1);
  });

  it("leaves Prusa 3MF bodies unpainted in the base color and paints only cutout floors", async () => {
    const bin = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [
          {
            ...peanutStripBoxMesh("bin-1", "bin-2x1x6", 83.5, 41.5, 42),
            role: "bin",
          },
        ],
      },
      "prusa-3mf",
      { baseColor: "#112233", insertColor: "#aabbcc" },
    );
    const binFiles = unzipSync(bin.bytes);
    const binConfig = strFromU8(binFiles["Metadata/Slic3r_PE.config"]!);
    const binModel = strFromU8(binFiles["3D/3dmodel.model"]!);
    expect(binConfig).toContain("; filament_colour = #112233");
    expect(binModel).not.toContain("slic3rpe:mmu_segmentation=");

    const insert = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [pocketedInsert()],
      },
      "prusa-3mf",
      { baseColor: "#112233", insertColor: "#aabbcc" },
    );
    const insertFiles = unzipSync(insert.bytes);
    const insertConfig = strFromU8(insertFiles["Metadata/Slic3r_PE.config"]!);
    const insertModel = strFromU8(insertFiles["3D/3dmodel.model"]!);
    expect(insertConfig).toContain("; filament_colour = #112233;#aabbcc");
    expect(insertModel).toContain('slic3rpe:mmu_segmentation="8"');
    expect(insertModel).not.toContain('slic3rpe:mmu_segmentation="4"');
    expect(insertModel.match(/slic3rpe:mmu_segmentation="8"/g)).toHaveLength(1);
  });

  it("uses the default base and insert colors when none are passed", async () => {
    const result = await exportModel(
      {
        solids: [],
        curves: [],
        diagnostics: [],
        meshPreview: [pocketedInsert()],
      },
      "bambu-3mf",
    );
    const project = JSON.parse(
      strFromU8(unzipSync(result.bytes)["Metadata/project_settings.config"]!),
    ) as { filament_colour?: string[] };
    expect(project.filament_colour).toEqual(["#a3a3a3", "#ffffff"]);
  });
});

describe("zipped part names", () => {
  it("numbers later parts that share a label", async () => {
    const evaluation = {
      solids: [],
      curves: [],
      diagnostics: [],
      meshPreview: [
        peanutStripBoxMesh("a", "plate"),
        peanutStripBoxMesh("b", "plate"),
      ],
    };
    const zipped = await exportModel(evaluation, "stl");
    expect(Object.keys(unzipSync(zipped.bytes)).sort()).toEqual([
      "plate-2.stl",
      "plate.stl",
    ]);

    const labels = exportMeshesStlBundle(evaluation.meshPreview);
    expect(Object.keys(unzipSync(labels.bytes)).sort()).toEqual([
      "plate-2.stl",
      "plate.stl",
    ]);
  });
});
