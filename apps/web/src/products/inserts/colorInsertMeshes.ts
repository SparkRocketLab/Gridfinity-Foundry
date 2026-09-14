import type { MeshPreview } from "@gridfinity-studio/geometry";

/** Upward, nearly flat faces below the top rim are tool pocket floors. */
const FLOOR_NORMAL_Z = 0.92;
const TOP_CLEARANCE_MM = 0.35;
/** Finger-notch trough faces vary in Z; pocket floors from planar cuts do not. */
const FLOOR_FLAT_TOLERANCE_MM = 0.08;

export const DEFAULT_BIN_COLOR = "#a3a3a3";
export const DEFAULT_INSERT_COLOR = "#ffffff";

function meshMaxZ(positions: Float32Array): number {
  let maxZ = -Infinity;
  for (let i = 2; i < positions.length; i += 3) {
    maxZ = Math.max(maxZ, positions[i]!);
  }
  return Number.isFinite(maxZ) ? maxZ : 0;
}

function triangleNormal(
  positions: Float32Array,
  normals: Float32Array | undefined,
  i0: number,
  i1: number,
  i2: number,
): { nx: number; ny: number; nz: number } {
  if (normals && normals.length === positions.length) {
    const nx =
      (normals[i0 * 3]! + normals[i1 * 3]! + normals[i2 * 3]!) / 3;
    const ny =
      (normals[i0 * 3 + 1]! + normals[i1 * 3 + 1]! + normals[i2 * 3 + 1]!) / 3;
    const nz =
      (normals[i0 * 3 + 2]! + normals[i1 * 3 + 2]! + normals[i2 * 3 + 2]!) / 3;
    const len = Math.hypot(nx, ny, nz) || 1;
    return { nx: nx / len, ny: ny / len, nz: nz / len };
  }
  const ax = positions[i0 * 3]!;
  const ay = positions[i0 * 3 + 1]!;
  const az = positions[i0 * 3 + 2]!;
  const bx = positions[i1 * 3]!;
  const by = positions[i1 * 3 + 1]!;
  const bz = positions[i1 * 3 + 2]!;
  const cx = positions[i2 * 3]!;
  const cy = positions[i2 * 3 + 1]!;
  const cz = positions[i2 * 3 + 2]!;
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
  return { nx: nx / len, ny: ny / len, nz: nz / len };
}

function appendTriangle(
  targetPos: number[],
  targetNrm: number[],
  positions: Float32Array,
  normals: Float32Array | undefined,
  i0: number,
  i1: number,
  i2: number,
): void {
  const ax = positions[i0 * 3]!;
  const ay = positions[i0 * 3 + 1]!;
  const az = positions[i0 * 3 + 2]!;
  const bx = positions[i1 * 3]!;
  const by = positions[i1 * 3 + 1]!;
  const bz = positions[i1 * 3 + 2]!;
  const cx = positions[i2 * 3]!;
  const cy = positions[i2 * 3 + 1]!;
  const cz = positions[i2 * 3 + 2]!;
  const { nx, ny, nz } = triangleNormal(positions, normals, i0, i1, i2);

  for (const [x, y, z] of [
    [ax, ay, az],
    [bx, by, bz],
    [cx, cy, cz],
  ] as const) {
    targetPos.push(x, y, z);
    targetNrm.push(nx, ny, nz);
  }
}

function isToolPocketFloor(
  positions: Float32Array,
  normals: Float32Array | undefined,
  i0: number,
  i1: number,
  i2: number,
  maxZ: number,
): boolean {
  const az = positions[i0 * 3 + 2]!;
  const bz = positions[i1 * 3 + 2]!;
  const cz = positions[i2 * 3 + 2]!;
  const avgZ = (az + bz + cz) / 3;
  if (avgZ >= maxZ - TOP_CLEARANCE_MM) {
    return false;
  }
  const zSpan = Math.max(az, bz, cz) - Math.min(az, bz, cz);
  // Curved finger-notch trough faces always span Z; planar pocket floors do not.
  if (zSpan > FLOOR_FLAT_TOLERANCE_MM) {
    return false;
  }
  const { nz } = triangleNormal(positions, normals, i0, i1, i2);
  return nz > FLOOR_NORMAL_Z;
}

function packMesh(
  base: MeshPreview,
  suffix: string,
  positions: number[],
  normals: number[],
  color: string,
): MeshPreview | null {
  if (positions.length < 9) {
    return null;
  }
  return {
    ...base,
    id: base.id ? `${base.id}-${suffix}` : suffix,
    label: base.label ? `${base.label}-${suffix}` : suffix,
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: undefined,
    color,
  };
}

/** Split insert solids so pocket floors can use a different preview color. */
export function colorInsertMeshes(
  meshes: MeshPreview[],
  options: { binColor: string; insertColor: string },
): MeshPreview[] {
  const { binColor, insertColor } = options;
  const result: MeshPreview[] = [];

  for (const mesh of meshes) {
    if (mesh.role !== "insert" && mesh.role !== "bin") {
      result.push({ ...mesh, color: mesh.color ?? binColor });
      continue;
    }

    const positions = mesh.positions;
    const normals = mesh.normals;
    const maxZ = meshMaxZ(positions);
    const bodyPos: number[] = [];
    const bodyNrm: number[] = [];
    const floorPos: number[] = [];
    const floorNrm: number[] = [];

    const visit = (i0: number, i1: number, i2: number) => {
      const floor = isToolPocketFloor(positions, normals, i0, i1, i2, maxZ);
      appendTriangle(
        floor ? floorPos : bodyPos,
        floor ? floorNrm : bodyNrm,
        positions,
        normals,
        i0,
        i1,
        i2,
      );
    };

    if (mesh.indices && mesh.indices.length >= 3) {
      for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
        visit(mesh.indices[i]!, mesh.indices[i + 1]!, mesh.indices[i + 2]!);
      }
    } else {
      const vertexCount = Math.floor(positions.length / 3);
      for (let i = 0; i + 2 < vertexCount; i += 3) {
        visit(i, i + 1, i + 2);
      }
    }

    const body = packMesh(mesh, "bin", bodyPos, bodyNrm, binColor);
    const floors = packMesh(mesh, "insert", floorPos, floorNrm, insertColor);
    if (body) {
      result.push(body);
    }
    if (floors) {
      result.push(floors);
    }
    if (!body && !floors) {
      result.push({ ...mesh, color: binColor });
    }
  }

  return result;
}
