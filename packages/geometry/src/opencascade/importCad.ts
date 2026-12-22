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
import { tessellateShape } from "../insert/tessellate.js";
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

export function blobFromBytes(
  bytes: ArrayBuffer | Uint8Array,
  mimeType: string,
): Blob {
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
 * Approximate clearance by scaling about the AABB center.
 * Uses the largest per-axis factor so every direction grows by at least
 * {@link clearanceMm} (organic STEP solids often fail true B-rep offset).
 */
export function expandSolidByAabbScale(
  shape: Shape3D,
  clearanceMm: number,
): Shape3D {
  if (!Number.isFinite(clearanceMm) || Math.abs(clearanceMm) < 1e-9) {
    return shape;
  }
  const bounds = cadBoundsMm(shape);
  const fx = (bounds.sizeX + 2 * clearanceMm) / bounds.sizeX;
  const fy = (bounds.sizeY + 2 * clearanceMm) / bounds.sizeY;
  const fz = (bounds.sizeZ + 2 * clearanceMm) / bounds.sizeZ;
  // Positive clearance: grow enough on every axis. Negative: shrink enough.
  const factor =
    clearanceMm > 0 ? Math.max(fx, fy, fz) : Math.min(fx, fy, fz);
  if (!Number.isFinite(factor) || factor <= 0) {
    throw new Error("Invalid AABB scale factor for clearance");
  }
  const { x, y, z } = bounds.center;
  return asSolid(shape.scale(factor, [x, y, z]));
}

function offsetSolidByJoin(
  shape: Shape3D,
  offsetMm: number,
  tolerance: number,
): Shape3D {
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
  } finally {
    offsetBuilder.delete();
  }
}

export type OffsetSolidMethod = "none" | "brep-offset" | "aabb-scale";

export type OffsetSolidResult = {
  shape: Shape3D;
  method: OffsetSolidMethod;
  requestedMm: number;
  /** Per-axis growth of the AABB half-extent versus the original solid. */
  growthMm: { x: number; y: number; z: number };
};

function boundsGrowthMm(
  before: CadBoundsMm,
  after: CadBoundsMm,
): OffsetSolidResult["growthMm"] {
  return {
    x: (after.sizeX - before.sizeX) / 2,
    y: (after.sizeY - before.sizeY) / 2,
    z: (after.sizeZ - before.sizeZ) / 2,
  };
}

/**
 * Inflate (or shrink) a solid for mesh-cutout clearance.
 * Prefers OpenCascade offset join; falls back to AABB scale when the B-rep
 * offset cannot complete (common on complex imported STEP solids).
 */
export function offsetSolidDetailed(
  shape: Shape3D,
  offsetMm: number,
  tolerance = 1e-3,
): OffsetSolidResult {
  const before = cadBoundsMm(shape);
  if (!Number.isFinite(offsetMm) || Math.abs(offsetMm) < 1e-9) {
    return {
      shape,
      method: "none",
      requestedMm: offsetMm,
      growthMm: { x: 0, y: 0, z: 0 },
    };
  }
  try {
    const next = offsetSolidByJoin(shape, offsetMm, tolerance);
    return {
      shape: next,
      method: "brep-offset",
      requestedMm: offsetMm,
      growthMm: boundsGrowthMm(before, cadBoundsMm(next)),
    };
  } catch (error) {
    try {
      const next = expandSolidByAabbScale(shape, offsetMm);
      return {
        shape: next,
        method: "aabb-scale",
        requestedMm: offsetMm,
        growthMm: boundsGrowthMm(before, cadBoundsMm(next)),
      };
    } catch {
      throw new Error(
        `Solid offset failed (${formatCadError(error)}). Try a smaller clearance.`,
      );
    }
  }
}

export function offsetSolid(
  shape: Shape3D,
  offsetMm: number,
  tolerance = 1e-3,
): Shape3D {
  return offsetSolidDetailed(shape, offsetMm, tolerance).shape;
}

/** Measure AABB of an imported CAD blob (requires OpenCascade). Prefer JS STL measure in the UI. */
export async function measureCadBounds(
  bytes: ArrayBuffer | Uint8Array,
  kind: CadImportKind,
): Promise<CadBoundsMm> {
  const shape = await importCadSolid(bytes, kind);
  return cadBoundsMm(shape);
}

/**
 * Expand an indexed mesh into interleaved triangle positions
 * (same layout as {@link stlTrianglePositions} in the web mesh-cutout UI).
 */
export function interleavedTrianglePositions(
  positions: Float32Array,
  indices: Uint32Array,
  maxTriangles = 40_000,
): Float32Array {
  const triCount = Math.floor(indices.length / 3);
  if (triCount <= 0) {
    return new Float32Array();
  }
  const stride = Math.max(1, Math.ceil(triCount / maxTriangles));
  const count = Math.ceil(triCount / stride);
  const out = new Float32Array(count * 9);
  let write = 0;
  for (let t = 0; t < triCount; t += stride) {
    for (let k = 0; k < 3; k += 1) {
      const base = indices[t * 3 + k]! * 3;
      out[write++] = positions[base]!;
      out[write++] = positions[base + 1]!;
      out[write++] = positions[base + 2]!;
    }
  }
  return out.slice(0, write);
}

export type CadMeasureMesh = {
  bounds: CadBoundsMm;
  /** Interleaved xyz per triangle vertex for Orient preview / silhouette. */
  trianglePositions: Float32Array;
};

/**
 * Import STEP/STL once, measure AABB, and tessellate a preview mesh.
 * Coarser tessellation is intentional — Orient silhouette does not need export quality.
 */
export async function measureAndTessellateCad(
  bytes: ArrayBuffer | Uint8Array,
  kind: CadImportKind,
  options?: { maxTriangles?: number },
): Promise<CadMeasureMesh> {
  const shape = await importCadSolid(bytes, kind);
  const bounds = cadBoundsMm(shape);
  const mesh = tessellateShape(shape, {
    tolerance: 0.4,
    angularTolerance: 0.5,
  });
  const trianglePositions = interleavedTrianglePositions(
    mesh.positions,
    mesh.indices,
    options?.maxTriangles ?? 40_000,
  );
  return { bounds, trianglePositions };
}
