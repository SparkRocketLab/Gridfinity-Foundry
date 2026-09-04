import { describe, expect, it } from "vitest";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import { buildBaseplateMesh } from "@gridfinity-studio/geometry";
import { baseplateStlFilename, exportModel } from "./index.js";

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
});
