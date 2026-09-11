import { describe, expect, it } from "vitest";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import { buildBaseplateMesh } from "@gridfinity-studio/geometry";
import {
  baseplateExportFilename,
  baseplateStlFilename,
  exportModel,
} from "./index.js";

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
