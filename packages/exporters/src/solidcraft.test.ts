import { describe, expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { createEmptyDocument } from "@gridfinity-studio/document";
import {
  buildBaseplateFeature,
  buildBinShellFeature,
} from "@gridfinity-studio/gridfinity";
import type { MeshPreview } from "@gridfinity-studio/geometry";
import { binExportFilename, exportModel } from "./index.js";
import { writeSolidCraft } from "./solidcraft.js";

const mesh: MeshPreview = {
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
  indices: new Uint32Array([0, 1, 2]),
};

function unpacked(bytes: Uint8Array): {
  container: { format: string };
  doc: {
    name: string;
    params: Array<{ name: string; expr: string }>;
    features: Array<{ name?: string; suppressed?: boolean }>;
  };
} {
  const files = unzipSync(bytes);
  return {
    container: JSON.parse(strFromU8(files["container.json"]!)) as {
      format: string;
    },
    doc: JSON.parse(strFromU8(files["document.json"]!)) as {
      name: string;
      params: Array<{ name: string; expr: string }>;
      features: Array<{ name?: string; suppressed?: boolean }>;
    },
  };
}

function expr(
  doc: { params: Array<{ name: string; expr: string }> },
  name: string,
): string {
  const param = doc.params.find((item) => item.name === name);
  if (!param) {
    throw new Error(name);
  }
  return param.expr;
}

function suppressed(
  doc: { features: Array<{ name?: string; suppressed?: boolean }> },
  name: string,
): boolean {
  const feature = doc.features.find((item) => item.name === name);
  if (!feature) {
    throw new Error(name);
  }
  return feature.suppressed === true;
}

describe("writeSolidCraft", () => {
  it("writes a filled bin with the cavity, magnets, and lip turned off", async () => {
    const document = {
      ...createEmptyDocument({
        title: "Blank",
        gridfinity: { gridSizeMm: 42 },
      }),
      features: [
        buildBinShellFeature({
          unitsX: 3,
          unitsY: 2,
          heightUnits: 4,
          wallThicknessMm: 1.6,
          binStyle: "filled",
          magnets: false,
          lipDesign: "none",
        }),
      ],
    };
    const result = await exportModel(
      { solids: [], curves: [], diagnostics: [], meshPreview: [mesh] },
      "solidcraft",
      { filename: binExportFilename(3, 2, 4, "solidcraft"), document },
    );
    expect(result.filename).toBe("bin-3x2x4u.sc");
    const { container, doc } = unpacked(result.bytes);
    expect(container.format).toBe("solidcraft-container/1");
    expect(doc.name).toBe("Blank");
    expect(expr(doc, "Grid")).toBe("42 mm");
    expect(expr(doc, "UnitsX")).toBe("3");
    expect(expr(doc, "UnitsY")).toBe("2");
    expect(expr(doc, "HeightUnits")).toBe("4");
    expect(expr(doc, "Wall")).toBe("1.6 mm");
    expect(expr(doc, "Lip")).toBe("0");
    expect(expr(doc, "Width")).toBe("Grid * UnitsX - Clearance");
    expect(suppressed(doc, "Cavity")).toBe(true);
    expect(suppressed(doc, "MagnetHole")).toBe(true);
    expect(suppressed(doc, "MagnetHoles")).toBe(true);
    expect(suppressed(doc, "StackingLip")).toBe(true);
  });

  it("keeps a normal bin's cavity, magnets, and lip", () => {
    const document = {
      ...createEmptyDocument({ title: "Bin" }),
      features: [
        buildBinShellFeature({
          unitsX: 2,
          unitsY: 1,
          heightUnits: 6,
          magnets: true,
          lipDesign: "default",
          binStyle: "normal",
        }),
      ],
    };
    const { doc } = unpacked(writeSolidCraft(document));
    expect(expr(doc, "Lip")).toBe("1");
    expect(suppressed(doc, "Cavity")).toBe(false);
    expect(suppressed(doc, "MagnetHole")).toBe(false);
    expect(suppressed(doc, "StackingLip")).toBe(false);
  });

  it("writes a baseplate from columns, rows, and spacers", () => {
    const document = {
      ...createEmptyDocument({
        title: "Plate",
        gridfinity: { gridSizeMm: 21 },
      }),
      features: [
        buildBaseplateFeature({
          unitsX: 4,
          unitsY: 1,
          spacerWestMm: 3,
          spacerEastMm: 1,
        }),
      ],
    };
    const { doc } = unpacked(writeSolidCraft(document));
    expect(expr(doc, "Grid")).toBe("21 mm");
    expect(expr(doc, "Columns")).toBe("4");
    expect(expr(doc, "Rows")).toBe("1");
    expect(expr(doc, "West")).toBe("3 mm");
    expect(expr(doc, "East")).toBe("1 mm");
    expect(expr(doc, "Width")).toBe("Grid * Columns + West + East");
  });
});
