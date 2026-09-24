import {
  cast,
  downcast,
  getOC,
  importSTEP,
  importSTL,
  isShape3D,
  makeBox,
  type Shape3D,
} from "replicad";
import { asSolid } from "./solid.js";

export type CadImportKind = "stl" | "step";

export type CadBoundsMm = {
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
  center: { x: number; y: number; z: number };
};

function blobFromBytes(bytes: ArrayBuffer | Uint8Array, mimeType: string): Blob {
  const view =
    bytes instanceof Uint8Array
      ? bytes
      : new Uint8Array(bytes);
  // Copy into a plain ArrayBuffer so BlobPart typing accepts it.
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return new Blob([copy.buffer], { type: mimeType });
}

export function formatCadError(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (typeof error === "string" && error.trim()) {
    return error;
  }
  try {
    return String(error);
  } catch {
    return "Unknown OpenCascade error";
  }
}

/** Import an STL or STEP file into a B-rep solid. */
export async function importCadSolid(
  bytes: ArrayBuffer | Uint8Array,
  kind: CadImportKind,
): Promise<Shape3D> {
  const blob = blobFromBytes(
    bytes,
    kind === "step" ? "application/step" : "model/stl",
  );
  try {
    const shape =
      kind === "step" ? await importSTEP(blob) : await importSTL(blob);
    if (!isShape3D(shape)) {
      throw new Error(`Imported ${kind.toUpperCase()} is not a 3D solid`);
    }
    return asSolid(shape);
  } catch (error) {
    throw new Error(
      kind === "stl"
        ? `Could not convert this STL to a solid (${formatCadError(error)}). The mesh may not be watertight.`
        : `Could not import STEP (${formatCadError(error)}).`,
    );
  }
}

/**
 * Rectangular prism matching mesh AABB (origin-centered XY, Z from 0..sizeZ).
 * Used when STL→BRep conversion fails on open / non-manifold meshes.
 */
export function boxSolidFromBounds(bounds: {
  sizeX: number;
  sizeY: number;
  sizeZ: number;
}): Shape3D {
  const hx = Math.max(0.05, bounds.sizeX) / 2;
  const hy = Math.max(0.05, bounds.sizeY) / 2;
  const hz = Math.max(0.05, bounds.sizeZ);
  return asSolid(makeBox([-hx, -hy, 0], [hx, hy, hz]));
}

export function cadBoundsMm(shape: Shape3D): CadBoundsMm {
  const box = shape.boundingBox;
  const [[minX, minY, minZ], [maxX, maxY, maxZ]] = box.bounds;
  const sizeX = Math.max(0.01, maxX - minX);
  const sizeY = Math.max(0.01, maxY - minY);
  const sizeZ = Math.max(0.01, maxZ - minZ);
  return {
    sizeX,
    sizeY,
    sizeZ,
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
    center: {
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
      z: (minZ + maxZ) / 2,
    },
  };
}

/**
 * Inflate (or shrink) a solid uniformly with OpenCascade's offset join.
 * Clearance of 0 returns the input shape unchanged.
 */
export function offsetSolid(
  shape: Shape3D,
  offsetMm: number,
  tolerance = 1e-3,
): Shape3D {
  if (!Number.isFinite(offsetMm) || Math.abs(offsetMm) < 1e-9) {
    return shape;
  }
  const oc = getOC();
  const offsetBuilder = new oc.BRepOffsetAPI_MakeOffsetShape();
  try {
    offsetBuilder.PerformByJoin(
      shape.wrapped,
      offsetMm,
      tolerance,
      oc.BRepOffset_Mode.BRepOffset_Skin,
      false,
      false,
      oc.GeomAbs_JoinType.GeomAbs_Arc,
      false,
    );
    if (typeof offsetBuilder.IsDone === "function" && !offsetBuilder.IsDone()) {
      throw new Error("Solid offset did not complete");
    }
    const raw = cast(downcast(offsetBuilder.Shape()));
    if (!isShape3D(raw)) {
      throw new Error("Solid offset did not produce a 3D shape");
    }
    return asSolid(raw);
  } catch (error) {
    throw new Error(
      `Solid offset failed (${formatCadError(error)}). Try a smaller clearance.`,
    );
  } finally {
    offsetBuilder.delete();
  }
}

/** Measure AABB of an imported CAD blob (requires OpenCascade). Prefer JS STL measure in the UI. */
export async function measureCadBounds(
  bytes: ArrayBuffer | Uint8Array,
  kind: CadImportKind,
): Promise<CadBoundsMm> {
  const shape = await importCadSolid(bytes, kind);
  return cadBoundsMm(shape);
}
