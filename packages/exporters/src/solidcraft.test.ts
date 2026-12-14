import { describe, expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import {
  createEmptyDocument,
  identityTransform2D,
} from "@gridfinity-studio/document";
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
    features: Array<{ name?: string; suppressed?: boolean; type?: string }>;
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
      features: Array<{ name?: string; suppressed?: boolean; type?: string }>;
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

  it("cuts a traced outline as an editable pocket", () => {
    const document = {
      ...createEmptyDocument({ title: "Trace" }),
      features: [
        buildBinShellFeature({
          unitsX: 2,
          unitsY: 1,
          heightUnits: 6,
          lipDesign: "default",
        }),
      ],
      tools: [
        {
          id: "tool-1",
          name: "Driver",
          outlines: [
            {
              id: "outline",
              points: [
                { x: 12, y: 8 },
                { x: 32, y: 8 },
                { x: 32, y: 22 },
                { x: 12, y: 22 },
              ],
            },
          ],
          transform: identityTransform2D(),
          depthProfile: { kind: "constant" as const, depthMm: 10 },
          outlineSpace: "world" as const,
        },
      ],
    };
    const { doc } = unpacked(writeSolidCraft(document));
    expect(suppressed(doc, "Cavity")).toBe(true);
    expect(expr(doc, "TraceDepth1")).toBe("10 mm");
    expect(expr(doc, "Trace1X1")).toBe("12 mm");
    expect(expr(doc, "Trace1Y2")).toBe("8 mm");
    const pocket = doc.features.find((feature) => feature.name === "Pocket1");
    expect(pocket?.suppressed).toBe(false);
    expect(pocket?.type).toBe("extrude");
  });

  it("cuts a 3D model's footprint to the buried depth", () => {
    const document = {
      ...createEmptyDocument({ title: "Mesh" }),
      features: [
        buildBinShellFeature({
          unitsX: 2,
          unitsY: 1,
          heightUnits: 6,
          pocketOffsetMm: 2,
        }),
      ],
      tools: [
        {
          id: "mesh-1",
          name: "Housing",
          outlines: [
            {
              id: "outline",
              points: [
                { x: -10, y: -5 },
                { x: 10, y: -5 },
                { x: 10, y: 5 },
                { x: -10, y: 5 },
              ],
            },
          ],
          transform: {
            ...identityTransform2D(),
            translation: { x: 40, y: 20 },
          },
          depthProfile: { kind: "constant" as const, depthMm: 24 },
          outlineSpace: "world" as const,
          meshBoundsMm: { sizeX: 20, sizeY: 10, sizeZ: 30 },
          meshCutoutMode: "3d" as const,
          meshLayoutFace: "bottom" as const,
        },
      ],
    };
    const { doc } = unpacked(writeSolidCraft(document));
    expect(expr(doc, "TraceDepth1")).toBe("17 mm");
    expect(expr(doc, "Trace1X1")).toBe("30 mm");
    expect(expr(doc, "Trace1Y1")).toBe("15 mm");
  });
});
