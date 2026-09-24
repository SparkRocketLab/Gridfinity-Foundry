import { importSTLAsMesh } from "replicad";
import { formatCadError } from "../opencascade/importCad.js";
import { isManifoldReady } from "../opencascade/manifoldRuntime.js";
import { isOpenCascadeReady } from "../opencascade/runtime.js";
import { solidifyMeshShape } from "./solidifyMesh.js";

export type SolidifyStlBounds = {
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
};

export type SolidifyStlResult = {
  positions: Float32Array;
  indices: Uint32Array;
  normals: Float32Array;
  bounds: SolidifyStlBounds;
  filledHollow: boolean;
  wasHollow: boolean;
  /** Binary STL of the (possibly solidified) mesh for later boolean cut. */
  stlBytes: ArrayBuffer;
  warning?: string;
};

function blobFromBytes(bytes: ArrayBuffer | Uint8Array): Blob {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return new Blob([copy.buffer], { type: "model/stl" });
}

function flatNormals(
  positions: Float32Array,
  indices: Uint32Array,
): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i]! * 3;
    const ib = indices[i + 1]! * 3;
    const ic = indices[i + 2]! * 3;
    const ax = positions[ia]!;
    const ay = positions[ia + 1]!;
    const az = positions[ia + 2]!;
    const bx = positions[ib]!;
    const by = positions[ib + 1]!;
    const bz = positions[ib + 2]!;
    const cx = positions[ic]!;
    const cy = positions[ic + 1]!;
    const cz = positions[ic + 2]!;
    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    for (const base of [ia, ib, ic]) {
      normals[base] = nx;
      normals[base + 1] = ny;
      normals[base + 2] = nz;
    }
  }
  return normals;
}

/**
 * Import an STL, fill hollow cores, and return a preview mesh plus binary STL
 * bytes for the later cavity boolean (so Orient can show the filled model).
 */
export async function solidifyStlForPreview(
  bytes: ArrayBuffer,
  onProgress?: (progress: { label: string; fraction: number }) => void,
): Promise<SolidifyStlResult> {
  if (!isOpenCascadeReady()) {
    throw new Error("OpenCascade is required to import the STL for solidify.");
  }
  if (!isManifoldReady()) {
    throw new Error("Manifold is required to solidify hollow STLs.");
  }

  onProgress?.({ label: "Importing STL…", fraction: 0.15 });
  let shape = await importSTLAsMesh(blobFromBytes(bytes));

  onProgress?.({ label: "Filling hollow core…", fraction: 0.45 });
  const solidified = solidifyMeshShape(shape);
  shape = solidified.shape;

  onProgress?.({ label: "Building filled preview…", fraction: 0.75 });
  const mesh = shape.mesh();
  const positions = new Float32Array(mesh.vertices);
  const indices = Uint32Array.from(mesh.triangles);
  const normals =
    mesh.normals.length === positions.length
      ? new Float32Array(mesh.normals)
      : flatNormals(positions, indices);

  const box = shape.boundingBox;
  const [[minX, minY, minZ], [maxX, maxY, maxZ]] = box.bounds;
  const bounds: SolidifyStlBounds = {
    sizeX: Math.max(0.01, maxX - minX),
    sizeY: Math.max(0.01, maxY - minY),
    sizeZ: Math.max(0.01, maxZ - minZ),
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
  };

  onProgress?.({ label: "Packing solidified STL…", fraction: 0.9 });
  const stlBlob = shape.blobSTL({ binary: true });
  const stlBytes = await stlBlob.arrayBuffer();

  return {
    positions,
    indices,
    normals,
    bounds,
    filledHollow: solidified.filledHollow,
    wasHollow: solidified.wasHollow,
    stlBytes,
    warning: solidified.warning,
  };
}

export function formatSolidifyError(error: unknown): string {
  return `Solidify failed (${formatCadError(error)}).`;
}
