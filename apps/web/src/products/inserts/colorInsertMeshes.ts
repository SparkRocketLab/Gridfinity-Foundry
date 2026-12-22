import type { MeshPreview } from "@gridfinity-studio/geometry";
import {
  isToolPocketFloor,
  meshMaxZ,
  triangleNormal,
} from "@gridfinity-studio/geometry";
import {
  DEFAULT_BASE_COLOR,
  DEFAULT_INSERT_COLOR,
} from "../../persist/preferences";

export const DEFAULT_BIN_COLOR = DEFAULT_BASE_COLOR;
export { DEFAULT_INSERT_COLOR };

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
