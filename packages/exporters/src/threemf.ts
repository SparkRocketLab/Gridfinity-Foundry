import { strToU8, zipSync } from "fflate";
import {
  isToolPocketFloor,
  meshMaxZ,
  type MeshPreview,
} from "@gridfinity-studio/geometry";

export const FILAMENT_TYPES = ["PLA", "PETG"] as const;
export type FilamentType = (typeof FILAMENT_TYPES)[number];

export const DEFAULT_BASE_COLOR = "#a3a3a3";
export const DEFAULT_INSERT_COLOR = "#ffffff";

export type ModelPaintColors = {
  baseColor?: string;
  insertColor?: string;
};

export type Bambu3mfOptions = {
  gridSizeMm?: number;
  filament?: FilamentType;
} & ModelPaintColors;

export type Prusa3mfOptions = {
  gridSizeMm?: number;
  filament?: FilamentType;
} & ModelPaintColors;

type PaintDialect = "bambu" | "prusa";

type ResolvedPaintColors = {
  baseColor: string;
  insertColor: string;
};

function normalizeHexColor(value: string | undefined, fallback: string): string {
  if (!value) {
    return fallback;
  }
  const raw = value.trim().replace(/^#/, "");
  const full =
    raw.length === 3
      ? raw
          .split("")
          .map((part) => part + part)
          .join("")
      : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return fallback;
  }
  return `#${full.toLowerCase()}`;
}

function resolvePaintColors(options: ModelPaintColors): ResolvedPaintColors {
  return {
    baseColor: normalizeHexColor(options.baseColor, DEFAULT_BASE_COLOR),
    insertColor: normalizeHexColor(options.insertColor, DEFAULT_INSERT_COLOR),
  };
}

/** Whole-triangle paint: filament 1 is `4`, filament 2 is `8`. */
function paintCode(filament: 1 | 2): string {
  return filament === 2 ? "8" : "4";
}

function filamentType(value: FilamentType | undefined): FilamentType {
  return value === "PETG" ? "PETG" : "PLA";
}

function filamentSettingsId(filament: FilamentType): string {
  return filament === "PETG" ? "Generic PETG" : "Generic PLA";
}

const BAMBU_STUDIO_VERSION = "02.02.00.00";
const PRUSA_SLICER_VERSION = "2.9.2";
/** PartPlate stride is bed * (1 + 1/5). */
const BAMBU_PART_PLATE_GAP = 1 / 5;
const PACK_GAP_MM = 4;

type PrinterBed = {
  widthMm: number;
  depthMm: number;
  heightMm: number;
};

type PlateOriginFn = (
  plateIndex: number,
  plateCount: number,
  printer: PrinterBed,
) => { x: number; y: number };

type BambuPrinter = {
  model: string;
  printerSettingsId: string;
  printSettingsId: string;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  bedExcludeArea: string[];
};

const BAMBU_X1_CARBON: BambuPrinter = {
  model: "Bambu Lab X1 Carbon",
  printerSettingsId: "Bambu Lab X1 Carbon 0.4 nozzle",
  printSettingsId: "0.20mm Standard @BBL X1C",
  widthMm: 256,
  depthMm: 256,
  heightMm: 256,
  bedExcludeArea: ["0x0", "18x0", "18x28", "0x28"],
};

const BAMBU_H2S: BambuPrinter = {
  model: "Bambu Lab H2S",
  printerSettingsId: "Bambu Lab H2S 0.4 nozzle",
  printSettingsId: "0.20mm Standard @BBL H2S",
  widthMm: 340,
  depthMm: 320,
  heightMm: 340,
  bedExcludeArea: [],
};

function partFitsPrinter(
  widthMm: number,
  depthMm: number,
  printer: PrinterBed,
): boolean {
  return (
    (widthMm <= printer.widthMm && depthMm <= printer.depthMm) ||
    (depthMm <= printer.widthMm && widthMm <= printer.depthMm)
  );
}

function chooseBambuPrinter(
  parts: Array<{ widthMm: number; depthMm: number }>,
): BambuPrinter {
  if (parts.every((part) => partFitsPrinter(part.widthMm, part.depthMm, BAMBU_X1_CARBON))) {
    return BAMBU_X1_CARBON;
  }
  return BAMBU_H2S;
}

function bambuPlateColumnCount(plateCount: number): number {
  const value = Math.sqrt(plateCount);
  const rounded = Math.round(value);
  return value > rounded ? rounded + 1 : rounded;
}

function bambuPlateOrigin(
  plateIndex: number,
  plateCount: number,
  printer: PrinterBed,
): { x: number; y: number } {
  const cols = Math.max(1, bambuPlateColumnCount(plateCount));
  const col = plateIndex % cols;
  const row = Math.floor(plateIndex / cols);
  return {
    x: col * printer.widthMm * (1 + BAMBU_PART_PLATE_GAP),
    y: -row * printer.depthMm * (1 + BAMBU_PART_PLATE_GAP),
  };
}

type Aabb = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
};

type NestGrid = {
  columns: number;
  rows: number;
  pitchMm: number;
  originX: number;
  originY: number;
};

type MeshWithGrid = MeshPreview & { grid?: NestGrid };

type LocalMesh = {
  mesh: MeshPreview;
  aabb: Aabb;
  positions: Float32Array;
  grid?: NestGrid;
  paints: Array<1 | 2>;
};

type PlacedObject = {
  /** Parent object Bambu assigns to a plate. */
  objectId: number;
  /** Mesh / volume object referenced by a component. */
  meshId: number;
  name: string;
  mesh: LocalMesh;
  plateIndex: number;
  tx: number;
  ty: number;
  tz: number;
};

function meshAabb(positions: ArrayLike<number>): Aabb {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]!;
    const y = positions[i + 1]!;
    const z = positions[i + 2]!;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

function sourceTrianglePaint(
  mesh: MeshPreview,
  i0: number,
  i1: number,
  i2: number,
  maxZ: number,
): 1 | 2 {
  if (mesh.role !== "insert") {
    return 1;
  }
  return isToolPocketFloor(mesh.positions, mesh.normals, i0, i1, i2, maxZ)
    ? 2
    : 1;
}

function meshTrianglePaints(mesh: MeshPreview): Array<1 | 2> {
  const maxZ = meshMaxZ(mesh.positions);
  const paints: Array<1 | 2> = [];
  if (mesh.indices && mesh.indices.length > 0) {
    for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
      paints.push(
        sourceTrianglePaint(
          mesh,
          mesh.indices[i]!,
          mesh.indices[i + 1]!,
          mesh.indices[i + 2]!,
          maxZ,
        ),
      );
    }
    return paints;
  }
  const count = Math.floor(mesh.positions.length / 9);
  for (let t = 0; t < count; t += 1) {
    const v = t * 3;
    paints.push(sourceTrianglePaint(mesh, v, v + 1, v + 2, maxZ));
  }
  return paints;
}

function localizeMesh(mesh: MeshPreview): LocalMesh {
  const aabb = meshAabb(mesh.positions);
  const positions = new Float32Array(mesh.positions.length);
  for (let i = 0; i < mesh.positions.length; i += 3) {
    positions[i] = mesh.positions[i]! - aabb.minX;
    positions[i + 1] = mesh.positions[i + 1]! - aabb.minY;
    positions[i + 2] = mesh.positions[i + 2]! - aabb.minZ;
  }
  const sourceGrid = (mesh as MeshWithGrid).grid;
  return {
    mesh,
    aabb: {
      minX: 0,
      maxX: aabb.maxX - aabb.minX,
      minY: 0,
      maxY: aabb.maxY - aabb.minY,
      minZ: 0,
      maxZ: aabb.maxZ - aabb.minZ,
    },
    positions,
    grid: sourceGrid
      ? {
          ...sourceGrid,
          originX: sourceGrid.originX - aabb.minX,
          originY: sourceGrid.originY - aabb.minY,
        }
      : undefined,
    paints: meshTrianglePaints(mesh),
  };
}

function xmlEscape(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fmt(value: number): string {
  const rounded = Number(value.toFixed(6));
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

function partName(mesh: MeshPreview, index: number): string {
  const label = mesh.label?.replace(/[^a-zA-Z0-9._-]+/g, "-");
  if (label) {
    return label;
  }
  return `part-${index + 1}`;
}

function partFitsBed(
  widthMm: number,
  depthMm: number,
  printer: PrinterBed,
): boolean {
  return (
    widthMm <= printer.widthMm + 1e-6 && depthMm <= printer.depthMm + 1e-6
  );
}

/** Rotate 90° CCW about Z so X maps to Y and the AABB stays at the origin. */
function rotateLocalMesh90(local: LocalMesh): LocalMesh {
  const width = local.aabb.maxX;
  const positions = new Float32Array(local.positions.length);
  for (let i = 0; i < local.positions.length; i += 3) {
    const x = local.positions[i]!;
    const y = local.positions[i + 1]!;
    positions[i] = y;
    positions[i + 1] = width - x;
    positions[i + 2] = local.positions[i + 2]!;
  }
  return {
    ...local,
    positions,
    aabb: {
      ...local.aabb,
      maxX: local.aabb.maxY,
      maxY: width,
    },
    grid: undefined,
    paints: local.paints,
  };
}

function orientOnBed(local: LocalMesh, printer: PrinterBed): LocalMesh {
  const width = local.aabb.maxX;
  const depth = local.aabb.maxY;
  if (partFitsBed(width, depth, printer)) {
    return local;
  }
  if (partFitsBed(depth, width, printer)) {
    return rotateLocalMesh90(local);
  }
  return local;
}

type StripPack = {
  packW: number;
  packD: number;
  local: Array<{ tx: number; ty: number }>;
};

type PlateStripPack = {
  stack: "x" | "y";
  pack: StripPack;
  groupW: number;
  groupD: number;
};

/** Pack strips in rows along X, wrapping when they exceed maxWidthMm. */
function layoutStripPack(
  strips: Array<{ widthMm: number; depthMm: number }>,
  maxWidthMm: number,
  gapMm: number,
): StripPack {
  let cursorX = 0;
  let cursorY = 0;
  let rowHeight = 0;
  let packW = 0;
  const local: Array<{ tx: number; ty: number }> = [];
  for (const strip of strips) {
    if (cursorX > 1e-6 && cursorX + strip.widthMm > maxWidthMm + 1e-6) {
      cursorX = 0;
      cursorY += rowHeight + gapMm;
      rowHeight = 0;
    }
    local.push({ tx: cursorX, ty: cursorY });
    cursorX += strip.widthMm + gapMm;
    rowHeight = Math.max(rowHeight, strip.depthMm);
    packW = Math.max(packW, cursorX - gapMm);
  }
  return {
    packW,
    packD: strips.length === 0 ? 0 : cursorY + rowHeight,
    local,
  };
}

/**
 * Fit peanuts on the same bed as a plate by shifting the plate off-center.
 * Prefer stacking peanuts below (south / −Y) when plate + gap + pack fits.
 */
function packPlateAndStrips(
  plateW: number,
  plateD: number,
  strips: Array<{ widthMm: number; depthMm: number }>,
  printer: PrinterBed,
  gapMm = PACK_GAP_MM,
): PlateStripPack | null {
  if (strips.length === 0) {
    return null;
  }
  const yPack = layoutStripPack(strips, printer.widthMm, gapMm);
  if (
    Math.max(plateW, yPack.packW) <= printer.widthMm + 1e-6 &&
    plateD + gapMm + yPack.packD <= printer.depthMm + 1e-6
  ) {
    return {
      stack: "y",
      pack: yPack,
      groupW: Math.max(plateW, yPack.packW),
      groupD: plateD + gapMm + yPack.packD,
    };
  }
  const xPack = layoutStripPack(strips, printer.depthMm, gapMm);
  if (
    Math.max(plateD, xPack.packD) <= printer.depthMm + 1e-6 &&
    plateW + gapMm + xPack.packW <= printer.widthMm + 1e-6
  ) {
    return {
      stack: "x",
      pack: xPack,
      groupW: plateW + gapMm + xPack.packW,
      groupD: Math.max(plateD, xPack.packD),
    };
  }
  return null;
}

function weldMesh(local: LocalMesh): {
  vertices: Array<[number, number, number]>;
  triangles: Array<[number, number, number]>;
  paints: Array<1 | 2>;
} {
  const pos = local.positions;
  const indexOf = (() => {
    const seen = new Map<string, number>();
    const vertices: Array<[number, number, number]> = [];
    return {
      vertices,
      at(x: number, y: number, z: number): number {
        const key = `${Math.round(x * 1e5)}:${Math.round(y * 1e5)}:${Math.round(z * 1e5)}`;
        const existing = seen.get(key);
        if (existing !== undefined) {
          return existing;
        }
        const id = vertices.length;
        seen.set(key, id);
        vertices.push([x, y, z]);
        return id;
      },
    };
  })();

  const triangles: Array<[number, number, number]> = [];
  const paints: Array<1 | 2> = [];
  let sourceIndex = 0;
  const push = (ia: number, ib: number, ic: number) => {
    const paint = local.paints[sourceIndex] ?? 1;
    sourceIndex += 1;
    const a = indexOf.at(pos[ia * 3]!, pos[ia * 3 + 1]!, pos[ia * 3 + 2]!);
    const b = indexOf.at(pos[ib * 3]!, pos[ib * 3 + 1]!, pos[ib * 3 + 2]!);
    const c = indexOf.at(pos[ic * 3]!, pos[ic * 3 + 1]!, pos[ic * 3 + 2]!);
    if (a !== b && b !== c && c !== a) {
      triangles.push([a, b, c]);
      paints.push(paint);
    }
  };

  const indices = local.mesh.indices;
  if (indices && indices.length > 0) {
    for (let i = 0; i + 2 < indices.length; i += 3) {
      push(indices[i]!, indices[i + 1]!, indices[i + 2]!);
    }
  } else {
    const count = Math.floor(pos.length / 9);
    for (let t = 0; t < count; t += 1) {
      const v = t * 3;
      push(v, v + 1, v + 2);
    }
  }

  return { vertices: indexOf.vertices, triangles, paints };
}

function paintAttribute(dialect: PaintDialect, filament: 1 | 2): string {
  if (filament !== 2) {
    return "";
  }
  const code = paintCode(filament);
  return dialect === "prusa"
    ? ` slic3rpe:mmu_segmentation="${code}"`
    : ` paint_color="${code}"`;
}

function writeMeshXml(
  local: LocalMesh,
  dialect: PaintDialect,
): {
  vertices: string;
  triangles: string;
  triangleCount: number;
  paints: Array<1 | 2>;
} {
  const welded = weldMesh(local);
  return {
    vertices: welded.vertices
      .map(
        ([x, y, z]) =>
          `          <vertex x="${fmt(x)}" y="${fmt(y)}" z="${fmt(z)}"/>`,
      )
      .join("\n"),
    triangles: welded.triangles
      .map(
        ([a, b, c], index) =>
          `          <triangle v1="${a}" v2="${b}" v3="${c}"${paintAttribute(dialect, welded.paints[index] ?? 1)}/>`,
      )
      .join("\n"),
    triangleCount: welded.triangles.length,
    paints: welded.paints,
  };
}

function placedUsesInsertPaint(placed: PlacedObject[]): boolean {
  return placed.some((object) =>
    weldMesh(object.mesh).paints.some((paint) => paint === 2),
  );
}

function filamentPalette(
  placed: PlacedObject[],
  colors: ResolvedPaintColors,
): string[] {
  return placedUsesInsertPaint(placed)
    ? [colors.baseColor, colors.insertColor]
    : [colors.baseColor];
}

function collectParts(meshes: MeshPreview[]): {
  plates: Array<{ mesh: LocalMesh; source: MeshPreview; index: number }>;
  strips: MeshPreview[];
} {
  const segments = meshes.filter((mesh) => mesh.role === "baseplate-segment");
  const peanuts = meshes.filter((mesh) => mesh.role === "peanut");
  const leftover = meshes.filter(
    (mesh) => mesh.role !== "baseplate-segment" && mesh.role !== "peanut",
  );
  const plates = (segments.length > 0 ? segments : leftover).map(
    (mesh, index) => ({
      mesh: localizeMesh(mesh),
      source: mesh,
      index,
    }),
  );
  if (plates.length === 0) {
    throw new Error("No mesh available to export");
  }
  return { plates, strips: peanuts };
}

function stackedGroupOrigin(
  origin: { x: number; y: number },
  printer: PrinterBed,
  groupW: number,
  groupD: number,
): { x: number; y: number } {
  return {
    x: origin.x + (printer.widthMm - groupW) / 2,
    y: origin.y + (printer.depthMm - groupD) / 2,
  };
}

function placeCollected(
  rawPlates: Array<{ mesh: LocalMesh; source: MeshPreview; index: number }>,
  rawStrips: MeshPreview[],
  printer: PrinterBed,
  plateOrigin: PlateOriginFn,
): PlacedObject[] {
  const plates = rawPlates.map((plate) => ({
    ...plate,
    mesh: orientOnBed(plate.mesh, printer),
  }));
  const strips = rawStrips.map((mesh) =>
    orientOnBed(localizeMesh(mesh), printer),
  );
  const stripSizes = strips.map((strip) => ({
    widthMm: strip.aabb.maxX,
    depthMm: strip.aabb.maxY,
  }));
  let packed: { plateIndex: number; layout: PlateStripPack } | null = null;
  for (const plate of plates) {
    const layout = packPlateAndStrips(
      plate.mesh.aabb.maxX,
      plate.mesh.aabb.maxY,
      stripSizes,
      printer,
    );
    if (layout) {
      packed = { plateIndex: plate.index, layout };
      break;
    }
  }
  const extraStripPlate = strips.length > 0 && !packed;
  const plateCount = plates.length + (extraStripPlate ? 1 : 0);

  const placed: PlacedObject[] = [];
  let nextId = 1;
  const allocIds = () => {
    const meshId = nextId;
    nextId += 1;
    const objectId = nextId;
    nextId += 1;
    return { meshId, objectId };
  };
  const plateCorner = (plateIndex: number, widthMm: number, depthMm: number) => {
    const origin = plateOrigin(plateIndex, plateCount, printer);
    return {
      tx: origin.x + (printer.widthMm - widthMm) / 2,
      ty: origin.y + (printer.depthMm - depthMm) / 2,
    };
  };

  for (const plate of plates) {
    const width = plate.mesh.aabb.maxX;
    const depth = plate.mesh.aabb.maxY;
    const origin = plateOrigin(plate.index, plateCount, printer);
    let pose = plateCorner(plate.index, width, depth);
    if (packed && packed.plateIndex === plate.index) {
      const group = stackedGroupOrigin(
        origin,
        printer,
        packed.layout.groupW,
        packed.layout.groupD,
      );
      pose =
        packed.layout.stack === "y"
          ? {
              tx: origin.x + (printer.widthMm - width) / 2,
              ty: group.y + packed.layout.pack.packD + PACK_GAP_MM,
            }
          : {
              tx: group.x + packed.layout.pack.packW + PACK_GAP_MM,
              ty: origin.y + (printer.depthMm - depth) / 2,
            };
    }
    placed.push({
      ...allocIds(),
      name: partName(plate.source, plate.index),
      mesh: plate.mesh,
      plateIndex: plate.index,
      tx: pose.tx,
      ty: pose.ty,
      tz: 0,
    });
  }

  if (packed) {
    const origin = plateOrigin(packed.plateIndex, plateCount, printer);
    const group = stackedGroupOrigin(
      origin,
      printer,
      packed.layout.groupW,
      packed.layout.groupD,
    );
    const packOrigin =
      packed.layout.stack === "y"
        ? {
            x: origin.x + (printer.widthMm - packed.layout.pack.packW) / 2,
            y: group.y,
          }
        : {
            x: group.x,
            y: origin.y + (printer.depthMm - packed.layout.pack.packD) / 2,
          };
    for (const [index, strip] of strips.entries()) {
      const local = packed.layout.pack.local[index]!;
      placed.push({
        ...allocIds(),
        name: partName(strip.mesh, placed.length),
        mesh: strip,
        plateIndex: packed.plateIndex,
        tx: packOrigin.x + local.tx,
        ty: packOrigin.y + local.ty,
        tz: 0,
      });
    }
  } else if (strips.length > 0) {
    const stripPlate = plates.length;
    const origin = plateOrigin(stripPlate, plateCount, printer);
    let cursorX = origin.x + PACK_GAP_MM;
    let cursorY = origin.y + PACK_GAP_MM;
    let rowHeight = 0;
    const maxX = origin.x + printer.widthMm - PACK_GAP_MM;
    for (const strip of strips) {
      if (
        cursorX > origin.x + PACK_GAP_MM + 1e-6 &&
        cursorX + strip.aabb.maxX > maxX
      ) {
        cursorX = origin.x + PACK_GAP_MM;
        cursorY += rowHeight + PACK_GAP_MM;
        rowHeight = 0;
      }
      placed.push({
        ...allocIds(),
        name: partName(strip.mesh, placed.length),
        mesh: strip,
        plateIndex: stripPlate,
        tx: cursorX,
        ty: cursorY,
        tz: 0,
      });
      cursorX += strip.aabb.maxX + PACK_GAP_MM;
      rowHeight = Math.max(rowHeight, strip.aabb.maxY);
    }
  }

  return placed;
}

function modelXml(placed: PlacedObject[]): string {
  const resources = placed.flatMap((object) => {
    const { vertices, triangles } = writeMeshXml(object.mesh, "bambu");
    return [
      `      <object id="${object.meshId}" type="model">
        <mesh>
          <vertices>
${vertices}
          </vertices>
          <triangles>
${triangles}
          </triangles>
        </mesh>
      </object>`,
      `      <object id="${object.objectId}" name="${xmlEscape(object.name)}" type="model">
        <components>
          <component objectid="${object.meshId}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>
        </components>
      </object>`,
    ];
  });
  const items = placed.map(
    (object) =>
      `      <item objectid="${object.objectId}" transform="1 0 0 0 1 0 0 0 1 ${fmt(object.tx)} ${fmt(object.ty)} ${fmt(object.tz)}"/>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">
  <metadata name="Application">BambuStudio-${BAMBU_STUDIO_VERSION}</metadata>
  <metadata name="BambuStudio:3mfVersion">1</metadata>
  <resources>
${resources.join("\n")}
  </resources>
  <build>
${items.join("\n")}
  </build>
</model>
`;
}

function modelSettingsXml(placed: PlacedObject[]): string {
  const objectBlocks = placed.map(
    (object) => `  <object id="${object.objectId}">
    <metadata key="name" value="${xmlEscape(object.name)}"/>
    <metadata key="extruder" value="1"/>
    <part id="${object.meshId}" subtype="normal_part">
      <metadata key="name" value="${xmlEscape(object.name)}"/>
      <metadata key="matrix" value="1 0 0 0 1 0 0 0 1 0 0 0"/>
      <metadata key="extruder" value="1"/>
    </part>
  </object>`,
  );

  const plateCount = placed.reduce(
    (max, object) => Math.max(max, object.plateIndex + 1),
    0,
  );
  const plates: string[] = [];
  for (let plateIndex = 0; plateIndex < plateCount; plateIndex += 1) {
    const members = placed.filter((object) => object.plateIndex === plateIndex);
    const instances = members
      .map(
        (object) => `    <model_instance>
      <metadata key="object_id" value="${object.objectId}"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="${object.objectId}"/>
    </model_instance>`,
      )
      .join("\n");
    plates.push(`  <plate>
    <metadata key="plater_id" value="${plateIndex + 1}"/>
    <metadata key="plater_name" value=""/>
    <metadata key="locked" value="false"/>
${instances}
  </plate>`);
  }

  const assemble = placed
    .map(
      (object) =>
        `    <assemble_item object_id="${object.objectId}" instance_id="0" transform="1 0 0 0 1 0 0 0 1 ${fmt(object.tx)} ${fmt(object.ty)} ${fmt(object.tz)}" offset="0 0 0"/>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<config>
${objectBlocks.join("\n")}
${plates.join("\n")}
  <assemble>
${assemble}
  </assemble>
</config>
`;
}

function contentTypesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
  <Override PartName="/Metadata/model_settings.config" ContentType="application/octet-stream"/>
  <Override PartName="/Metadata/project_settings.config" ContentType="application/octet-stream"/>
</Types>
`;
}

function rootRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/>
</Relationships>
`;
}

function modelRelsXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rel-2" Type="http://schemas.bambulab.com/package/2021/3mf/model-settings" Target="/Metadata/model_settings.config"/>
  <Relationship Id="rel-3" Type="http://schemas.bambulab.com/package/2021/3mf/project-settings" Target="/Metadata/project_settings.config"/>
</Relationships>
`;
}

/**
 * Bambu Studio only applies plate assignments when project_settings.config
 * parses into a non-empty print config. Without it, Studio treats the file as
 * an old project and dumps every object onto one bed.
 */
function projectSettingsJson(
  printer: BambuPrinter,
  filament: FilamentType,
  colours: string[],
): string {
  return `${JSON.stringify(
    {
      version: BAMBU_STUDIO_VERSION,
      name: "project_settings",
      from: "project",
      printer_model: printer.model,
      printer_variant: "0.4",
      printer_settings_id: printer.printerSettingsId,
      nozzle_diameter: ["0.4"],
      extruder_type: ["DirectDrive"],
      filament_colour: colours,
      filament_type: colours.map(() => filament),
      filament_diameter: colours.map(() => "1.75"),
      filament_settings_id: colours.map(() => filamentSettingsId(filament)),
      print_settings_id: printer.printSettingsId,
      printable_area: [
        "0x0",
        `${printer.widthMm}x0`,
        `${printer.widthMm}x${printer.depthMm}`,
        `0x${printer.depthMm}`,
      ],
      printable_height: String(printer.heightMm),
      bed_exclude_area: printer.bedExcludeArea,
    },
    null,
    4,
  )}\n`;
}

/**
 * Bambu Studio project 3MF: one object per mesh, one plate per baseplate
 * segment. Peanuts share a plate when the plate can shift off-center to
 * leave room below; otherwise they occupy their own plate.
 */
export function writeBambu3mf(
  meshes: MeshPreview[],
  options: Bambu3mfOptions = {},
): Uint8Array {
  if (meshes.length === 0) {
    throw new Error("No mesh available to export");
  }
  const parts = collectParts(meshes);
  const printer = chooseBambuPrinter(
    parts.plates.map((plate) => ({
      widthMm: plate.mesh.aabb.maxX,
      depthMm: plate.mesh.aabb.maxY,
    })),
  );
  const placed = placeCollected(
    parts.plates,
    parts.strips,
    printer,
    bambuPlateOrigin,
  );
  const colours = filamentPalette(placed, resolvePaintColors(options));
  return zipSync({
    "[Content_Types].xml": strToU8(contentTypesXml()),
    "_rels/.rels": strToU8(rootRelsXml()),
    "3D/3dmodel.model": strToU8(modelXml(placed)),
    "3D/_rels/3dmodel.model.rels": strToU8(modelRelsXml()),
    "Metadata/model_settings.config": strToU8(modelSettingsXml(placed)),
    "Metadata/project_settings.config": strToU8(
      projectSettingsJson(printer, filamentType(options.filament), colours),
    ),
  });
}

type PrusaPrinter = PrinterBed & {
  printerModel: string;
};

const PRUSA_MK4: PrusaPrinter = {
  printerModel: "MK4",
  widthMm: 250,
  depthMm: 210,
  heightMm: 220,
};

const PRUSA_XL: PrusaPrinter = {
  printerModel: "XL",
  widthMm: 360,
  depthMm: 360,
  heightMm: 360,
};

function choosePrusaPrinter(
  parts: Array<{ widthMm: number; depthMm: number }>,
): PrusaPrinter {
  if (
    parts.every((part) => partFitsPrinter(part.widthMm, part.depthMm, PRUSA_MK4))
  ) {
    return PRUSA_MK4;
  }
  return PRUSA_XL;
}

function prusaBedGap(printer: PrinterBed): number {
  return Math.min(100, Math.hypot(printer.widthMm, printer.depthMm) * 0.3);
}

/** PrusaSlicer 2.9 infers extra beds from this spiral grid of object positions. */
function prusaGridCoords(index: number): { x: number; y: number } {
  if (index === 0) {
    return { x: 0, y: 0 };
  }
  let id = index + 1;
  let a = 1;
  while ((a + 1) * (a + 1) < id) {
    a += 1;
  }
  id -= a * a;
  let x = a;
  let y = a;
  if (id <= a) {
    y = id - 1;
  } else {
    x = id - a - 1;
  }
  return { x, y };
}

function prusaPlateOrigin(
  plateIndex: number,
  _plateCount: number,
  printer: PrinterBed,
): { x: number; y: number } {
  const coords = prusaGridCoords(plateIndex);
  const gap = prusaBedGap(printer);
  return {
    x: coords.x * (printer.widthMm + gap),
    y: coords.y * (printer.depthMm + gap),
  };
}

function prusaIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function prusaProjectTitle(
  plates: Array<{ source: MeshPreview }>,
): string {
  if (plates.length > 0 && plates.every((plate) => plate.source.role === "bin")) {
    return "bin";
  }
  if (plates.length > 0 && plates.every((plate) => plate.source.role === "insert")) {
    return "insert";
  }
  return "baseplate";
}

function prusaModelXml(placed: PlacedObject[], title = "baseplate"): string {
  const resources = placed.map((object, index) => {
    const { vertices, triangles } = writeMeshXml(object.mesh, "prusa");
    const objectId = index + 1;
    return `      <object id="${objectId}" name="${xmlEscape(object.name)}" type="model">
        <mesh>
          <vertices>
${vertices}
          </vertices>
          <triangles>
${triangles}
          </triangles>
        </mesh>
      </object>`;
  });
  const items = placed.map(
    (object, index) =>
      `      <item objectid="${index + 1}" transform="1 0 0 0 1 0 0 0 1 ${fmt(object.tx)} ${fmt(object.ty)} ${fmt(object.tz)}"/>`,
  );
  const date = prusaIsoDate();
  return `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:slic3rpe="http://schemas.slic3r.org/3mf/2017/06">
  <metadata name="slic3rpe:Version3mf">1</metadata>
  <metadata name="Title">${xmlEscape(title)}</metadata>
  <metadata name="Designer"></metadata>
  <metadata name="Description">${xmlEscape(title)}</metadata>
  <metadata name="Copyright"></metadata>
  <metadata name="LicenseTerms"></metadata>
  <metadata name="Rating"></metadata>
  <metadata name="CreationDate">${date}</metadata>
  <metadata name="ModificationDate">${date}</metadata>
  <metadata name="Application">PrusaSlicer-${PRUSA_SLICER_VERSION}</metadata>
  <resources>
${resources.join("\n")}
  </resources>
  <build>
${items.join("\n")}
  </build>
</model>
`;
}

function prusaPrintConfig(
  printer: PrusaPrinter,
  filament: FilamentType,
  colours: string[],
): string {
  const bed = `0x0,${printer.widthMm}x0,${printer.widthMm}x${printer.depthMm},0x${printer.depthMm}`;
  const filamentTypes = colours.map(() => filament).join(";");
  return `; generated by PrusaSlicer ${PRUSA_SLICER_VERSION} on ${prusaIsoDate()} at 00:00:00 UTC

; printer_model = ${printer.printerModel}
; printer_variant = 0.4
; bed_shape = ${bed}
; max_print_height = ${printer.heightMm}
; nozzle_diameter = 0.4
; filament_type = ${filamentTypes}
; filament_colour = ${colours.join(";")}
; layer_height = 0.2
; fill_density = 20%
; perimeters = 3
`;
}

function prusaModelConfig(placed: PlacedObject[]): string {
  const objects = placed.map((object, index) => {
    const { triangleCount } = writeMeshXml(object.mesh, "prusa");
    const lastid = Math.max(0, triangleCount - 1);
    return `  <object id="${index + 1}" instancescount="1">
    <metadata type="object" key="name" value="${xmlEscape(object.name)}"/>
    <volume firstid="0" lastid="${lastid}">
      <metadata type="volume" key="name" value="${xmlEscape(object.name)}"/>
      <metadata type="volume" key="volume_type" value="ModelPart"/>
      <metadata type="volume" key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>
      <mesh edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/>
    </volume>
  </object>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<config>
${objects.join("\n")}
</config>
`;
}

function prusaContentTypesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
  <Default Extension="config" ContentType="application/octet-stream"/>
</Types>
`;
}

/**
 * PrusaSlicer project 3MF: one object per mesh, split segments on inferred
 * extra beds. Peanuts share a bed when the plate can shift off-center.
 */
export function writePrusa3mf(
  meshes: MeshPreview[],
  options: Prusa3mfOptions = {},
): Uint8Array {
  if (meshes.length === 0) {
    throw new Error("No mesh available to export");
  }
  const parts = collectParts(meshes);
  const printer = choosePrusaPrinter(
    parts.plates.map((plate) => ({
      widthMm: plate.mesh.aabb.maxX,
      depthMm: plate.mesh.aabb.maxY,
    })),
  );
  const placed = placeCollected(
    parts.plates,
    parts.strips,
    printer,
    prusaPlateOrigin,
  );
  const colours = filamentPalette(placed, resolvePaintColors(options));
  return zipSync({
    "[Content_Types].xml": strToU8(prusaContentTypesXml()),
    "_rels/.rels": strToU8(rootRelsXml()),
    "3D/3dmodel.model": strToU8(
      prusaModelXml(placed, prusaProjectTitle(parts.plates)),
    ),
    "Metadata/Slic3r_PE.config": strToU8(
      prusaPrintConfig(printer, filamentType(options.filament), colours),
    ),
    "Metadata/Slic3r_PE_model.config": strToU8(prusaModelConfig(placed)),
  });
}
