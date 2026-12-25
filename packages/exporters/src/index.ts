import { zipSync } from "fflate";
import type { StudioDocument } from "@gridfinity-studio/document";
import type { EvaluationResult, MeshPreview, SolidPreview } from "@gridfinity-studio/geometry";
import { ensureTopTextFont } from "@gridfinity-studio/geometry";
import { writeSolidCraftExport } from "./solidcraft.js";
import { writeStep } from "./step.js";
import { writeBambu3mf, writePrusa3mf, type FilamentType } from "./threemf.js";

export type ExportFormat =
  | "stl"
  | "3mf"
  | "bambu-3mf"
  | "prusa-3mf"
  | "step"
  | "solidcraft"
  | "dxf"
  | "svg"
  | "pdf";

export type ExportResult = {
  format: ExportFormat;
  mimeType: string;
  filename: string;
  bytes: Uint8Array;
};

export type ExportOptions = {
  filename?: string;
  /**
   * When true (default), multiple meshes are zipped as separate files.
   * A single mesh still exports as one file.
   */
  splitZip?: boolean;
  /** Grid pitch used to nest peanuts in Bambu 3MF plates. */
  gridSizeMm?: number;
  /** Filament written into Bambu and Prusa 3MF project settings. */
  filament?: FilamentType;
  /** Body filament color written into Bambu and Prusa 3MF files. */
  baseColor?: string;
  /** Cutout-floor paint color written into Bambu and Prusa 3MF files. */
  insertColor?: string;
  /** Design parameters for a SolidCraft export. */
  document?: StudioDocument;
  /** Imported STL/STEP bytes keyed by asset uri or id, for 3D cavities. */
  assetBytes?: Record<string, ArrayBuffer | Uint8Array>;
};

function triangleNormal(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): [number, number, number] {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;
  let nx = aby * acz - abz * acy;
  let ny = abz * acx - abx * acz;
  let nz = abx * acy - aby * acx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function meshTriangleCount(mesh: MeshPreview): number {
  if (mesh.indices && mesh.indices.length > 0) {
    return Math.floor(mesh.indices.length / 3);
  }
  return Math.floor(mesh.positions.length / 9);
}

function writeBinaryStl(meshes: MeshPreview[]): Uint8Array {
  let triCount = 0;
  for (const mesh of meshes) {
    triCount += meshTriangleCount(mesh);
  }

  const buffer = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buffer);
  const header = "Gridfinity Foundry";
  for (let i = 0; i < 80; i += 1) {
    view.setUint8(i, i < header.length ? header.charCodeAt(i) : 0);
  }
  view.setUint32(80, triCount, true);

  let offset = 84;
  for (const mesh of meshes) {
    const pos = mesh.positions;
    const indices = mesh.indices;

    const writeTri = (
      ax: number,
      ay: number,
      az: number,
      bx: number,
      by: number,
      bz: number,
      cx: number,
      cy: number,
      cz: number,
    ) => {
      const [nx, ny, nz] = triangleNormal(ax, ay, az, bx, by, bz, cx, cy, cz);
      view.setFloat32(offset, nx, true);
      view.setFloat32(offset + 4, ny, true);
      view.setFloat32(offset + 8, nz, true);
      view.setFloat32(offset + 12, ax, true);
      view.setFloat32(offset + 16, ay, true);
      view.setFloat32(offset + 20, az, true);
      view.setFloat32(offset + 24, bx, true);
      view.setFloat32(offset + 28, by, true);
      view.setFloat32(offset + 32, bz, true);
      view.setFloat32(offset + 36, cx, true);
      view.setFloat32(offset + 40, cy, true);
      view.setFloat32(offset + 44, cz, true);
      view.setUint16(offset + 48, 0, true);
      offset += 50;
    };

    if (indices && indices.length > 0) {
      for (let i = 0; i < indices.length; i += 3) {
        const ia = indices[i]! * 3;
        const ib = indices[i + 1]! * 3;
        const ic = indices[i + 2]! * 3;
        writeTri(
          pos[ia]!,
          pos[ia + 1]!,
          pos[ia + 2]!,
          pos[ib]!,
          pos[ib + 1]!,
          pos[ib + 2]!,
          pos[ic]!,
          pos[ic + 1]!,
          pos[ic + 2]!,
        );
      }
    } else {
      for (let i = 0; i + 8 < pos.length; i += 9) {
        writeTri(
          pos[i]!,
          pos[i + 1]!,
          pos[i + 2]!,
          pos[i + 3]!,
          pos[i + 4]!,
          pos[i + 5]!,
          pos[i + 6]!,
          pos[i + 7]!,
          pos[i + 8]!,
        );
      }
    }
  }

  return new Uint8Array(buffer);
}

function partNameForMesh(mesh: MeshPreview, index: number): string {
  const label = mesh.label?.replace(/[^a-zA-Z0-9._-]+/g, "-");
  if (label) {
    return label;
  }
  return `part-${index + 1}`;
}

/** `base.ext`, then `base-2.ext`, `base-3.ext`, … for names already taken. */
function takeUniqueEntryName(
  usedNames: Set<string>,
  base: string,
  ext: string,
): string {
  let filename = `${base}.${ext}`;
  let suffix = 2;
  while (usedNames.has(filename)) {
    filename = `${base}-${suffix}.${ext}`;
    suffix += 1;
  }
  usedNames.add(filename);
  return filename;
}

function localizeMeshXY(mesh: MeshPreview): MeshPreview {
  let minX = Infinity;
  let minY = Infinity;
  for (let i = 0; i < mesh.positions.length; i += 3) {
    minX = Math.min(minX, mesh.positions[i]!);
    minY = Math.min(minY, mesh.positions[i + 1]!);
  }
  const localPositions = new Float32Array(mesh.positions.length);
  for (let i = 0; i < mesh.positions.length; i += 3) {
    localPositions[i] = mesh.positions[i]! - minX;
    localPositions[i + 1] = mesh.positions[i + 1]! - minY;
    localPositions[i + 2] = mesh.positions[i + 2]!;
  }
  return {
    ...mesh,
    positions: localPositions,
  };
}

function zipExtension(filename: string, formatExt: string): string {
  return filename
    .replace(new RegExp(`\\.${formatExt}$`, "i"), ".zip")
    .replace(/\.zip$/i, ".zip");
}

function isSolidPreview(value: unknown): value is SolidPreview {
  return (
    typeof value === "object" &&
    value !== null &&
    "step" in value &&
    (value as SolidPreview).step instanceof Uint8Array
  );
}

function stepBytesForPart(
  evaluation: EvaluationResult,
  mesh: MeshPreview,
  index: number,
): Uint8Array {
  const solid = evaluation.solids.find(
    (item) =>
      isSolidPreview(item) &&
      ((mesh.id != null && item.id === mesh.id) ||
        (mesh.label != null && item.label === mesh.label)),
  );
  if (solid) {
    return solid.step;
  }
  return writeStep(localizeMeshXY(mesh), partNameForMesh(mesh, index));
}

/**
 * Exporters consume evaluated meshes/solids from the geometry kernel —
 * never live UI scene graphs.
 */
export async function exportModel(
  evaluation: EvaluationResult,
  format: ExportFormat,
  options: ExportOptions = {},
): Promise<ExportResult> {
  if (
    format !== "stl" &&
    format !== "step" &&
    format !== "bambu-3mf" &&
    format !== "prusa-3mf" &&
    format !== "solidcraft"
  ) {
    throw new Error(`Exporter for "${format}" is not implemented yet`);
  }
  if (evaluation.meshPreview.length === 0) {
    throw new Error("No mesh available to export");
  }

  if (format === "solidcraft") {
    if (!options.document) {
      throw new Error("No design available to export");
    }
    if (options.document.tools.some((tool) => tool.builtinShape === "topText")) {
      await ensureTopTextFont();
    }
    const packed = writeSolidCraftExport(options.document, {
      assetBytes: options.assetBytes,
    });
    const requested = options.filename ?? "model.sc";
    return {
      format,
      mimeType: packed.zipped ? "application/zip" : "application/octet-stream",
      filename: packed.zipped
        ? requested.replace(/\.sc$/i, ".zip")
        : requested,
      bytes: packed.bytes,
    };
  }

  if (format === "bambu-3mf" || format === "prusa-3mf") {
    const bytes =
      format === "prusa-3mf"
        ? writePrusa3mf(evaluation.meshPreview, {
            gridSizeMm: options.gridSizeMm,
            filament: options.filament,
            baseColor: options.baseColor,
            insertColor: options.insertColor,
          })
        : writeBambu3mf(evaluation.meshPreview, {
            gridSizeMm: options.gridSizeMm,
            filament: options.filament,
            baseColor: options.baseColor,
            insertColor: options.insertColor,
          });
    return {
      format,
      mimeType: "model/3mf",
      filename:
        options.filename ??
        (format === "prusa-3mf" ? "baseplate-prusa.3mf" : "baseplate-bambu.3mf"),
      bytes,
    };
  }

  const splitZip = options.splitZip !== false;
  const meshes = evaluation.meshPreview;
  const ext = format === "step" ? "step" : "stl";
  const mimeSingle =
    format === "step" ? "application/step" : "model/stl";

  if (!splitZip || meshes.length === 1) {
    const bytes =
      format === "step"
        ? stepBytesForPart(evaluation, meshes[0]!, 0)
        : writeBinaryStl(meshes);

    return {
      format,
      mimeType: mimeSingle,
      filename: options.filename ?? `baseplate.${ext}`,
      bytes,
    };
  }

  // Export each mesh in local coordinates: subtract bbox min XY so CAD/slicers
  // place parts near the origin independently.
  const files: Record<string, Uint8Array> = {};
  const usedNames = new Set<string>();
  for (const [index, mesh] of meshes.entries()) {
    const local = localizeMeshXY(mesh);
    const filename = takeUniqueEntryName(
      usedNames,
      partNameForMesh(mesh, index),
      ext,
    );
    files[filename] =
      format === "step"
        ? stepBytesForPart(evaluation, mesh, index)
        : writeBinaryStl([local]);
  }

  const zipped = zipSync(files);
  const baseName = zipExtension(
    options.filename ?? `baseplate.zip`,
    ext,
  );
  return {
    format,
    mimeType: "application/zip",
    filename: baseName.endsWith(".zip") ? baseName : `${baseName}.zip`,
    bytes: zipped,
  };
}

export function baseplateStlFilename(
  columns: number,
  rows: number,
  gridSizeMm: number,
): string {
  return `baseplate-${columns}x${rows}-${gridSizeMm}mm.stl`;
}

const MODEL_EXPORT_SUFFIX: Partial<Record<ExportFormat, string>> = {
  "bambu-3mf": "-bambu.3mf",
  "prusa-3mf": "-prusa.3mf",
  solidcraft: ".sc",
};

function heightUnitsLabel(heightUnits: number): string {
  return Number.isInteger(heightUnits)
    ? String(heightUnits)
    : heightUnits.toFixed(1);
}

/**
 * Filename for a bin or baseplate.
 * Slicer and SolidCraft suffixes win over the multi-part zip name.
 * Other formats fall through to `.step`, `.stl`, or `.zip`.
 */
function modelExportFilename(
  base: string,
  format: ExportFormat,
  multiPart = false,
): string {
  const suffix = MODEL_EXPORT_SUFFIX[format];
  if (suffix) {
    return `${base}${suffix}`;
  }
  if (multiPart) {
    return `${base}.zip`;
  }
  if (format === "step") {
    return `${base}.step`;
  }
  return `${base}.stl`;
}

export function baseplateExportFilename(
  columns: number,
  rows: number,
  gridSizeMm: number,
  multiPart: boolean,
  format: ExportFormat = "stl",
): string {
  return modelExportFilename(
    `baseplate-${columns}x${rows}-${gridSizeMm}mm`,
    format,
    multiPart,
  );
}

export function insertExportFilename(
  unitsX: number,
  unitsY: number,
  heightUnits: number,
  format: ExportFormat = "stl",
): string {
  return modelExportFilename(
    `insert-${unitsX}x${unitsY}x${heightUnitsLabel(heightUnits)}u`,
    format,
  );
}

export function binExportFilename(
  unitsX: number,
  unitsY: number,
  heightUnits: number,
  format: ExportFormat = "stl",
): string {
  return modelExportFilename(
    `bin-${unitsX}x${unitsY}x${heightUnitsLabel(heightUnits)}u`,
    format,
  );
}

export const SUPPORTED_EXPORT_FORMATS: ExportFormat[] = [
  "stl",
  "bambu-3mf",
  "prusa-3mf",
  "step",
  "solidcraft",
];

export { writeStep } from "./step.js";
export { writeBambu3mf, writePrusa3mf } from "./threemf.js";
export { writeSolidCraft, writeSolidCraftExport } from "./solidcraft.js";
export type { SolidCraftWriteOptions } from "./solidcraft.js";
export type { FilamentType } from "./threemf.js";
export {
  DEFAULT_BASE_COLOR,
  DEFAULT_INSERT_COLOR,
} from "./threemf.js";

/** Binary STL for one or more meshes (e.g. label plates). */
export function writeMeshesStl(meshes: MeshPreview[]): Uint8Array {
  return writeBinaryStl(meshes);
}

/**
 * Export one STL, or a zip of per-mesh STLs when there are multiple parts.
 */
export function exportMeshesStlBundle(
  meshes: MeshPreview[],
  options: { filename?: string } = {},
): ExportResult {
  if (meshes.length === 0) {
    throw new Error("No mesh available to export");
  }
  if (meshes.length === 1) {
    return {
      format: "stl",
      mimeType: "model/stl",
      filename: options.filename ?? `${partNameForMesh(meshes[0]!, 0)}.stl`,
      bytes: writeBinaryStl(meshes),
    };
  }
  const files: Record<string, Uint8Array> = {};
  const usedNames = new Set<string>();
  for (const [index, mesh] of meshes.entries()) {
    const filename = takeUniqueEntryName(
      usedNames,
      partNameForMesh(mesh, index),
      "stl",
    );
    files[filename] = writeBinaryStl([localizeMeshXY(mesh)]);
  }
  const zipped = zipSync(files);
  const baseName = options.filename ?? "labels.zip";
  return {
    format: "stl",
    mimeType: "application/zip",
    filename: baseName.endsWith(".zip") ? baseName : `${baseName}.zip`,
    bytes: zipped,
  };
}
