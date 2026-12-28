import { describe, expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import {
  createEmptyDocument,
  identityTransform2D,
} from "@gridfinity-studio/document";
import {
  GRIDFINITY,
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

type SolidCraftDoc = {
  name: string;
  params: Array<{ name: string; expr: string }>;
  features: Array<{
    name?: string;
    suppressed?: boolean;
    type?: string;
    sketch?: unknown;
  }>;
  occurrences?: unknown[];
};

function unpacked(bytes: Uint8Array): {
  container: { format: string };
  files: Record<string, Uint8Array>;
  doc: SolidCraftDoc;
} {
  const files = unzipSync(bytes);
  return {
    container: JSON.parse(strFromU8(files["container.json"]!)) as {
      format: string;
    },
    files,
    doc: JSON.parse(strFromU8(files["document.json"]!)) as SolidCraftDoc,
  };
}

function expr(doc: SolidCraftDoc, name: string): string {
  const param = doc.params.find((item) => item.name === name);
  if (!param) {
    throw new Error(name);
  }
  return param.expr;
}

function feature(
  doc: SolidCraftDoc,
  name: string,
): SolidCraftDoc["features"][number] {
  const found = doc.features.find((item) => item.name === name);
  if (!found) {
    throw new Error(name);
  }
  return found;
}

function suppressed(doc: SolidCraftDoc, name: string): boolean {
  return feature(doc, name).suppressed === true;
}

function cubeStl(): Uint8Array {
  const triangles: Array<[[number, number, number], [number, number, number], [number, number, number]]> = [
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
    expect(expr(doc, "HeightUnit")).toBe(`${GRIDFINITY.heightUnitMm} mm`);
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
    expect(suppressed(doc, "StackingLip")).toBe(true);
    expect(feature(doc, "LipOuter").type).toBe("loft");
    const lipInnerA = feature(doc, "LipInnerA").plane as { distance?: string };
    expect(lipInnerA.distance).toBe("Height - LipH");
    expect(feature(doc, "LipLower").type).toBe("loft");
    expect(feature(doc, "LipWall").type).toBe("extrude");
    expect(feature(doc, "LipUpper").type).toBe("loft");
    expect(expr(doc, "MagnetCut")).toBe("MagnetDepth + 0.2 mm");
    expect(expr(doc, "Floor")).toContain("PocketOffset");
  });

  it("exports an L-shaped bin from the occupancy outline", () => {
    const document = {
      ...createEmptyDocument({ title: "Ell" }),
      features: [
        buildBinShellFeature({
          unitsX: 2,
          unitsY: 2,
          heightUnits: 6,
          occupiedCells: [
            { col: 0, row: 0 },
            { col: 1, row: 0 },
            { col: 0, row: 1 },
          ],
          magnets: true,
          binStyle: "lightweight",
          labelSlot: true,
          fingerScoop: true,
          compartmentsX: 2,
          compartmentsY: 1,
        }),
      ],
    };
    const { doc } = unpacked(writeSolidCraft(document));
    const body = feature(doc, "BodySketch").sketch as {
      points?: Array<{ id?: string }>;
    };
    expect((body.points?.length ?? 0) > 8).toBe(true);
    expect(suppressed(doc, "MagnetHoles")).toBe(true);
    expect(feature(doc, "MagnetHole1").type).toBe("hole");
    expect(doc.features.some((item) => item.name === "MagnetHole12")).toBe(true);
    expect(doc.features.some((item) => item.name === "MagnetHole13")).toBe(false);
    expect(feature(doc, "LiteScoop1").type).toBe("loft");
    expect(doc.features.some((item) => item.name === "LiteScoop4")).toBe(false);
    expect(feature(doc, "LipOuter").type).toBe("loft");
    expect(feature(doc, "DividerPocket1").type).toBe("extrude");
    expect(feature(doc, "LabelLedge1").type).toBe("extrude");
    expect(feature(doc, "FingerScoop1")).toBeTruthy();
  });

  it("adds lightweight scoops, dividers, labels, and finger scoops", () => {
    const document = {
      ...createEmptyDocument({ title: "Lite" }),
      features: [
        buildBinShellFeature({
          unitsX: 2,
          unitsY: 2,
          heightUnits: 6,
          binStyle: "lightweight",
          compartmentsX: 2,
          compartmentsY: 1,
          labelSlot: true,
          fingerScoop: true,
          magnets: true,
        }),
      ],
    };
    const { doc } = unpacked(writeSolidCraft(document));
    expect(feature(doc, "LiteScoop1").type).toBe("loft");
    expect(feature(doc, "DividerPocket1").type).toBe("extrude");
    expect(feature(doc, "LabelLedge1").type).toBe("extrude");
    expect(feature(doc, "FingerScoop1")).toBeTruthy();
    expect(expr(doc, "CompartmentsX")).toBe("2");
    const lipInnerA = feature(doc, "LipInnerA").plane as { distance?: string };
    expect(lipInnerA.distance).toBe("Height - LipH");
    const lipSketch = feature(doc, "LipInnerA").sketch as {
      points?: Array<{ id?: string; exprs?: { x?: string } }>;
    };
    const corner = lipSketch.points?.find((point) => point.id === "corner1");
    expect(corner?.exprs?.x).toBe("LipBaseInset");
    const scoop = feature(doc, "FingerScoop1Sketch").sketch as {
      points?: Array<{ id?: string; pos?: number[] }>;
      curves?: Array<{ type?: string; a?: number; b?: number }>;
    };
    const center = scoop.points?.find((point) => point.id === "a1.center");
    expect(center?.pos?.[0]).toBeCloseTo(70.3, 5);
    expect(center?.pos?.[1]).toBeCloseTo(17.75, 5);
    const liteTop = feature(doc, "LiteScoop1Top").plane as { distance?: string };
    expect(liteTop.distance).toBe("8.6 mm");
  });

  it("cuts a printed label plate slot in the ledge", () => {
    const document = {
      ...createEmptyDocument({ title: "Printed" }),
      features: [
        buildBinShellFeature({
          unitsX: 2,
          unitsY: 1,
          heightUnits: 6,
          labelSlot: true,
          labelStyle: "printed",
        }),
      ],
    };
    const { doc } = unpacked(writeSolidCraft(document));
    expect(feature(doc, "LabelLedge1").type).toBe("extrude");
    expect(feature(doc, "LabelSlot1").type).toBe("extrude");
  });

  it("embosses top text on the rim", () => {
    const document = {
      ...createEmptyDocument({ title: "Text" }),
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
          id: "text-1",
          name: "Hi",
          outlines: [
            {
              id: "outline",
              points: [
                { x: 20, y: 16 },
                { x: 40, y: 16 },
                { x: 40, y: 24 },
                { x: 20, y: 24 },
              ],
            },
          ],
          transform: identityTransform2D(),
          depthProfile: { kind: "constant" as const, depthMm: 1 },
          builtinShape: "topText" as const,
          topText: { content: "Hi", sizeMm: 8 },
        },
      ],
    };
    const { doc } = unpacked(writeSolidCraft(document));
    expect(doc.features.some((item) => item.name?.startsWith("TopText"))).toBe(
      true,
    );
    expect(expr(doc, "LipRaise")).toBe("1 mm");
    const cavity = feature(doc, "Cavity") as {
      extent?: { distance?: string };
    };
    const cavitySketch = feature(doc, "CavitySketch") as {
      plane?: { distance?: string };
    };
    expect(cavity.extent?.distance).toBe("BodyH - Floor + 1 mm");
    expect(cavitySketch.plane?.distance).toBe("Height - Lip * LipH + 1 mm");
    const textSketch = feature(doc, "TopText1Sketch") as {
      plane?: { distance?: string };
    };
    expect(textSketch.plane?.distance).toBe(`${42 - 4.4 - 0.4} mm`);
    const names = doc.features.map((item) => item.name);
    expect(names.indexOf("TopText1")).toBeGreaterThan(-1);
    expect(names.indexOf("TopText1")).toBeLessThan(names.indexOf("Cavity"));
    expect(expr(doc, "CollarInset")).toBe("max(0.6 mm, Wall)");
    const lipInner = feature(doc, "LipInnerA") as {
      plane?: { distance?: string };
      sketch?: { points?: Array<{ exprs?: { x?: string } }> };
    };
    expect(lipInner.plane?.distance).toBe(
      "Height - LipH + 1 mm - 0.1 mm",
    );
    expect(lipInner.sketch?.points?.[1]?.exprs?.x).toBe("LipSmall + LipBig");
    const rim = feature(doc, "RimRaiseSketch") as {
      plane?: { distance?: string };
    };
    expect(rim.plane?.distance).toBe(
      "Height - Lip * LipH + LipRaise - 0.1 mm",
    );
    const rimCut = feature(doc, "RimRaise") as {
      extent?: { distance?: string };
    };
    expect(rimCut.extent?.distance).toBe("LipRaise - 0.1 mm");
    expect(names.indexOf("RimRaise")).toBeGreaterThan(names.indexOf("Cavity"));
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
    expect(feature(doc, "Blank").type).toBe("extrude");
    expect(expr(doc, "SocketTip")).toBe("0 mm");
    expect(feature(doc, "SockLower").type).toBe("loft");
    expect(feature(doc, "SockWall").type).toBe("extrude");
    expect(feature(doc, "SockUpper").type).toBe("loft");
  });

  it("adds magnet pads, screw countersinks, ultralight sockets, and peanut keys", () => {
    const document = {
      ...createEmptyDocument({ title: "Hardware" }),
      features: [
        buildBaseplateFeature({
          unitsX: 2,
          unitsY: 1,
          magnets: true,
          screws: true,
          ultralight: true,
          interconnects: true,
          peanutExtraCount: 1,
        }),
      ],
    };
    const { doc } = unpacked(writeSolidCraft(document));
    expect(feature(doc, "CornerPad").type).toBe("extrude");
    expect(feature(doc, "MagnetPocket").type).toBe("hole");
    expect(feature(doc, "ScrewHole").type).toBe("hole");
    expect(feature(doc, "UltralightSocket").type).toBe("loft");
    expect(feature(doc, "PeanutSlot1").type).toBe("extrude");
    expect(feature(doc, "PeanutKey1").type).toBe("extrude");
    const sockA = feature(doc, "UltraSock1").plane as { distance?: string };
    expect(sockA.distance).toBe("-0.4 mm");
    const magnet = feature(doc, "MagnetPocket");
    expect((magnet.position as number[])[2]).toBeCloseTo(3, 5);
    expect(magnet.direction).toEqual([0, 0, -1]);
    expect(magnet.depth).toBe("PadH - 0.6 mm");
    const overcut = feature(doc, "MagnetOvercut");
    expect(overcut.type).toBe("hole");
    expect((overcut.position as number[])[2]).toBeCloseTo(3, 5);
    expect(overcut.direction).toEqual([0, 0, 1]);
    expect(overcut.depth).toBe("0.4 mm");
    const screw = feature(doc, "ScrewHole");
    expect((screw.position as number[])[2]).toBeCloseTo(0, 5);
    expect(screw.depth).toBe("1.2 mm");
    const names = doc.features.map((item) => item.name);
    expect(names.indexOf("ScrewHole")).toBeLessThan(names.indexOf("MagnetPocket"));
  });

  it("starts a screw-only countersink on the pad top", () => {
    const document = {
      ...createEmptyDocument({ title: "Screws" }),
      features: [
        buildBaseplateFeature({
          unitsX: 2,
          unitsY: 1,
          magnets: false,
          screws: true,
        }),
      ],
    };
    const { doc } = unpacked(writeSolidCraft(document));
    const screw = feature(doc, "ScrewHole");
    expect((screw.position as number[])[2]).toBeCloseTo(2.4, 5);
    expect(screw.direction).toEqual([0, 0, -1]);
    expect(screw.depth).toBe("PadH + 0.6 mm");
    expect((screw.hole as { type?: string }).type).toBe("countersink");
  });

  it("insets socket rings behind peanut slots that lack interior backing", () => {
    const plain = {
      ...createEmptyDocument({ title: "PlainUltra" }),
      features: [
        buildBaseplateFeature({
          unitsX: 1,
          unitsY: 1,
          magnets: true,
          screws: true,
          ultralight: true,
        }),
      ],
    };
    const peanuts = {
      ...plain,
      features: [
        buildBaseplateFeature({
          unitsX: 1,
          unitsY: 1,
          magnets: true,
          screws: true,
          ultralight: true,
          interconnects: true,
        }),
      ],
    };
    const plainRing = (
      feature(unpacked(writeSolidCraft(plain)).doc, "UltraSock2").sketch as {
        points: Array<{ pos: number[] }>;
      }
    ).points.map((point) => point.pos);
    const peanutDoc = unpacked(writeSolidCraft(peanuts)).doc;
    const peanutSketch = peanutDoc.features.find(
      (item) => item.name === "UltraSockC1L2",
    );
    expect(peanutSketch).toBeTruthy();
    const peanutRing = (
      peanutSketch!.sketch as { points: Array<{ pos: number[] }> }
    ).points.map((point) => point.pos);
    const southMidY = (ring: number[][]) => {
      const candidates = ring.filter(
        (pos) => Math.abs(pos[0]! - 21) < 0.2 && pos[1]! > 0 && pos[1]! < 5,
      );
      return Math.min(...candidates.map((pos) => pos[1]!));
    };
    expect(southMidY(peanutRing)).toBeGreaterThan(southMidY(plainRing) + 0.2);
  });

  it("cuts a traced outline as a constrained pocket with holes and clearance", () => {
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
              holes: [
                [
                  { x: 18, y: 12 },
                  { x: 22, y: 12 },
                  { x: 22, y: 16 },
                  { x: 18, y: 16 },
                ],
              ],
            },
          ],
          transform: {
            ...identityTransform2D(),
            translation: { x: 2, y: 1 },
            rotationDeg: 0,
          },
          depthProfile: {
            kind: "stepped" as const,
            steps: [{ outlineIndex: 0, depthMm: 8 }],
          },
          clearanceMm: 0.4,
          outlineSpace: "world" as const,
        },
      ],
    };
    const { doc } = unpacked(writeSolidCraft(document));
    expect(suppressed(doc, "Cavity")).toBe(true);
    const lipInnerA = feature(doc, "LipInnerA").plane as { distance?: string };
    expect(lipInnerA.distance).toBe("Height - LipH");
    const lipSketch = feature(doc, "LipInnerA").sketch as {
      points?: Array<{ id?: string; exprs?: { x?: string } }>;
    };
    const corner = lipSketch.points?.find((point) => point.id === "corner1");
    expect(corner?.exprs?.x).toBe("LipBaseInset");
    expect(expr(doc, "LipBaseInset")).toContain("0.1 mm");
    expect(expr(doc, "PocketDepth1")).toBe("8 mm");
    expect(expr(doc, "Clearance1")).toBe("0.4 mm");
    expect(expr(doc, "Place1X")).toBe("2 mm");
    const sketch = feature(doc, "Pocket1Sketch");
    expect(sketch.type).toBe("sketch");
    const pocketSketch = sketch.sketch as { constraints?: unknown[] };
    expect((pocketSketch.constraints ?? []).length).toBeGreaterThan(0);
    expect(feature(doc, "Pocket1").type).toBe("extrude");
  });

  it("keeps a 2D mesh cutout as a silhouette pocket", () => {
    const document = {
      ...createEmptyDocument({ title: "Mesh2d" }),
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
          meshCutoutMode: "2d" as const,
          meshLayoutFace: "bottom" as const,
        },
      ],
    };
    const { doc } = unpacked(writeSolidCraft(document));
    expect(expr(doc, "PocketDepth1")).toBe("26 mm");
    expect(feature(doc, "Pocket1").type).toBe("extrude");
    expect(doc.features.some((item) => item.type === "mesh_import")).toBe(false);
  });

  it("imports a 3D STL cavity instead of a footprint pocket", () => {
    const stl = cubeStl();
    const document = {
      ...createEmptyDocument({ title: "Mesh3d" }),
      assets: [
        {
          id: "asset-1",
          kind: "stl" as const,
          uri: "cube.stl",
        },
      ],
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
          depthProfile: { kind: "constant" as const, depthMm: 24 },
          outlineSpace: "world" as const,
          sourceAssetId: "asset-1",
          meshBoundsMm: { sizeX: 10, sizeY: 10, sizeZ: 10 },
          meshCutoutMode: "3d" as const,
          meshLayoutFace: "bottom" as const,
          clearanceMm: 0.5,
        },
      ],
    };
    const packed = unpacked(
      writeSolidCraft(document, { assetBytes: { "cube.stl": stl } }),
    );
    expect(packed.doc.features.some((item) => item.type === "mesh_import")).toBe(
      true,
    );
    expect(packed.doc.features.some((item) => item.type === "mesh_convert")).toBe(
      true,
    );
    expect(packed.doc.features.some((item) => item.type === "combine")).toBe(
      true,
    );
    expect(expr(packed.doc, "Clearance1")).toBe("0.5 mm");
    expect(expr(packed.doc, "Place1X")).toBe("40 mm");
    expect(
      Object.keys(packed.files).some((name) => name.endsWith(".mesh")),
    ).toBe(true);
    expect(packed.doc.features.some((item) => item.name === "Pocket1")).toBe(
      false,
    );
  });

  it("refuses a 3D cavity when the source bytes are missing", () => {
    const document = {
      ...createEmptyDocument({ title: "Missing" }),
      assets: [{ id: "asset-1", kind: "stl" as const, uri: "cube.stl" }],
      features: [
        buildBinShellFeature({
          unitsX: 1,
          unitsY: 1,
          heightUnits: 3,
        }),
      ],
      tools: [
        {
          id: "mesh-1",
          name: "Housing",
          outlines: [],
          transform: identityTransform2D(),
          depthProfile: { kind: "constant" as const, depthMm: 10 },
          sourceAssetId: "asset-1",
          meshBoundsMm: { sizeX: 10, sizeY: 10, sizeZ: 10 },
          meshCutoutMode: "3d" as const,
        },
      ],
    };
    expect(() => writeSolidCraft(document)).toThrow(/STL|bytes|asset/i);
  });

  it("clips a split insert pocket to each segment", () => {
    const document = {
      ...createEmptyDocument({ title: "SplitInsert" }),
      features: [
        buildBinShellFeature({
          unitsX: 10,
          unitsY: 2,
          heightUnits: 6,
          splitToBuildPlate: true,
          buildPlateWidthMm: 220,
          buildPlateDepthMm: 220,
        }),
      ],
      tools: [
        {
          id: "tool-1",
          name: "Span",
          outlines: [
            {
              id: "outline",
              points: [
                { x: 150, y: 10 },
                { x: 280, y: 10 },
                { x: 280, y: 30 },
                { x: 150, y: 30 },
              ],
            },
          ],
          transform: identityTransform2D(),
          depthProfile: { kind: "constant" as const, depthMm: 8 },
          outlineSpace: "world" as const,
        },
      ],
    };
    const files = unzipSync(writeSolidCraft(document));
    const names = Object.keys(files);
    expect(names.length).toBeGreaterThan(1);
    const first = unpacked(files[names[0]!]!);
    const sketch = first.doc.features.find((item) => item.name === "Pocket1Sketch");
    expect(sketch).toBeTruthy();
    const points = (sketch?.sketch as { points?: Array<{ pos?: number[] }> })
      .points ?? [];
    const xs = points
      .filter((point) => point.pos && point.pos[0] !== 0)
      .map((point) => point.pos![0]!);
    expect(Math.max(...xs)).toBeLessThan(220);
    expect(Math.max(...xs)).toBeGreaterThan(200);
  });

  it("writes split baseplates as a zip of segment designs", () => {
    const document = {
      ...createEmptyDocument({ title: "Split" }),
      features: [
        buildBaseplateFeature({
          unitsX: 10,
          unitsY: 8,
          splitToBuildPlate: true,
          buildPlateWidthMm: 220,
          buildPlateDepthMm: 220,
        }),
      ],
    };
    const bytes = writeSolidCraft(document);
    const files = unzipSync(bytes);
    const names = Object.keys(files);
    expect(names.length).toBeGreaterThan(1);
    expect(names.every((name) => name.endsWith(".sc"))).toBe(true);
    const first = unpacked(files[names[0]!]!);
    expect(first.container.format).toBe("solidcraft-container/1");
  });

  it("throws when the document has neither a bin nor a baseplate", () => {
    expect(() => writeSolidCraft(createEmptyDocument({ title: "Empty" }))).toThrow(
      /bin|baseplate/i,
    );
  });
});
