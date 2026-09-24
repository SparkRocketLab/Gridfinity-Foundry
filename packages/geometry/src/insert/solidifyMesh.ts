import { getManifold, MeshShape } from "replicad";

export type VoxelGrid = {
  nx: number;
  ny: number;
  nz: number;
  origin: { x: number; y: number; z: number };
  cell: number;
  /** 0 empty, 1 solid (after exterior flood). */
  solid: Uint8Array;
};

/**
 * Mark voxels overlapped by a triangle (coarse AABB stamp + dilate seal).
 */
export function stampTriangleSurface(
  surface: Uint8Array,
  nx: number,
  ny: number,
  nz: number,
  origin: { x: number; y: number; z: number },
  cell: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): void {
  const minX = Math.min(ax, bx, cx);
  const minY = Math.min(ay, by, cy);
  const minZ = Math.min(az, bz, cz);
  const maxX = Math.max(ax, bx, cx);
  const maxY = Math.max(ay, by, cy);
  const maxZ = Math.max(az, bz, cz);
  const i0 = Math.max(0, Math.floor((minX - origin.x) / cell) - 1);
  const j0 = Math.max(0, Math.floor((minY - origin.y) / cell) - 1);
  const k0 = Math.max(0, Math.floor((minZ - origin.z) / cell) - 1);
  const i1 = Math.min(nx - 1, Math.ceil((maxX - origin.x) / cell) + 1);
  const j1 = Math.min(ny - 1, Math.ceil((maxY - origin.y) / cell) + 1);
  const k1 = Math.min(nz - 1, Math.ceil((maxZ - origin.z) / cell) + 1);

  const e1x = bx - ax;
  const e1y = by - ay;
  const e1z = bz - az;
  const e2x = cx - ax;
  const e2y = cy - ay;
  const e2z = cz - az;
  let nxn = e1y * e2z - e1z * e2y;
  let nyn = e1z * e2x - e1x * e2z;
  let nzn = e1x * e2y - e1y * e2x;
  const nLen = Math.hypot(nxn, nyn, nzn) || 1;
  nxn /= nLen;
  nyn /= nLen;
  nzn /= nLen;
  const planeD = -(nxn * ax + nyn * ay + nzn * az);
  const thresh = cell * 0.9;

  for (let k = k0; k <= k1; k += 1) {
    const z = origin.z + (k + 0.5) * cell;
    for (let j = j0; j <= j1; j += 1) {
      const y = origin.y + (j + 0.5) * cell;
      for (let i = i0; i <= i1; i += 1) {
        const x = origin.x + (i + 0.5) * cell;
        const dist = Math.abs(nxn * x + nyn * y + nzn * z + planeD);
        if (dist > thresh) {
          continue;
        }
        surface[i + j * nx + k * nx * ny] = 1;
      }
    }
  }
}

/**
 * Flood-fill exterior from the grid border through empty cells.
 * Anything not exterior becomes solid (fills enclosed hollow cores).
 */
export function floodFillSolidFromSurface(
  surface: Uint8Array,
  nx: number,
  ny: number,
  nz: number,
): Uint8Array {
  const exterior = new Uint8Array(nx * ny * nz);
  const stack: number[] = [];
  const tryPush = (i: number, j: number, k: number) => {
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) {
      return;
    }
    const idx = i + j * nx + k * nx * ny;
    if (exterior[idx] || surface[idx]) {
      return;
    }
    exterior[idx] = 1;
    stack.push(idx);
  };

  for (let j = 0; j < ny; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      tryPush(i, j, 0);
      tryPush(i, j, nz - 1);
    }
  }
  for (let k = 0; k < nz; k += 1) {
    for (let i = 0; i < nx; i += 1) {
      tryPush(i, 0, k);
      tryPush(i, ny - 1, k);
    }
    for (let j = 0; j < ny; j += 1) {
      tryPush(0, j, k);
      tryPush(nx - 1, j, k);
    }
  }

  while (stack.length > 0) {
    const idx = stack.pop()!;
    const i = idx % nx;
    const tmp = (idx / nx) | 0;
    const j = tmp % ny;
    const k = (tmp / ny) | 0;
    tryPush(i - 1, j, k);
    tryPush(i + 1, j, k);
    tryPush(i, j - 1, k);
    tryPush(i, j + 1, k);
    tryPush(i, j, k - 1);
    tryPush(i, j, k + 1);
  }

  const solid = new Uint8Array(nx * ny * nz);
  for (let idx = 0; idx < solid.length; idx += 1) {
    solid[idx] = exterior[idx] ? 0 : 1;
  }
  return solid;
}

/**
 * Chamfer distance (in cells) to the nearest opposite-class voxel.
 * Positive outside, negative inside — continuous field for smooth level sets.
 */
export function signedDistanceField(
  solid: Uint8Array,
  nx: number,
  ny: number,
  nz: number,
): Float32Array {
  const n = solid.length;
  const dist = new Float32Array(n);
  const INF = 1e9;
  for (let i = 0; i < n; i += 1) {
    dist[i] = INF;
  }

  const queue: number[] = [];
  const seed = (idx: number, value: number) => {
    if (dist[idx]! <= value) {
      return;
    }
    dist[idx] = value;
    queue.push(idx);
  };

  // Boundary seeds: solid next to empty (or grid edge).
  for (let k = 0; k < nz; k += 1) {
    for (let j = 0; j < ny; j += 1) {
      for (let i = 0; i < nx; i += 1) {
        const idx = i + j * nx + k * nx * ny;
        const s = solid[idx]!;
        let boundary = false;
        if (i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1) {
          boundary = true;
        } else {
          for (const [di, dj, dk] of [
            [1, 0, 0],
            [-1, 0, 0],
            [0, 1, 0],
            [0, -1, 0],
            [0, 0, 1],
            [0, 0, -1],
          ] as const) {
            const nidx = i + di + (j + dj) * nx + (k + dk) * nx * ny;
            if (solid[nidx] !== s) {
              boundary = true;
              break;
            }
          }
        }
        if (boundary) {
          seed(idx, 0);
        }
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++]!;
    const d = dist[idx]!;
    const i = idx % nx;
    const tmp = (idx / nx) | 0;
    const j = tmp % ny;
    const k = (tmp / ny) | 0;
    for (const [di, dj, dk] of [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ] as const) {
      const ii = i + di;
      const jj = j + dj;
      const kk = k + dk;
      if (ii < 0 || jj < 0 || kk < 0 || ii >= nx || jj >= ny || kk >= nz) {
        continue;
      }
      const nidx = ii + jj * nx + kk * nx * ny;
      const next = d + 1;
      if (next < dist[nidx]!) {
        dist[nidx] = next;
        queue.push(nidx);
      }
    }
  }

  const signed = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const d = Math.min(dist[i]!, nx + ny + nz);
    signed[i] = solid[i] ? -d : d;
  }
  return signed;
}

export function buildVoxelSolidFromMesh(
  vertices: ArrayLike<number>,
  triangles: ArrayLike<number>,
  options?: { maxCells?: number; padCells?: number },
): VoxelGrid | null {
  const maxCells = options?.maxCells ?? 72;
  const padCells = options?.padCells ?? 2;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < vertices.length; i += 3) {
    const x = vertices[i]!;
    const y = vertices[i + 1]!;
    const z = vertices[i + 2]!;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }
  if (!Number.isFinite(minX) || maxX < minX) {
    return null;
  }
  const sizeX = Math.max(0.01, maxX - minX);
  const sizeY = Math.max(0.01, maxY - minY);
  const sizeZ = Math.max(0.01, maxZ - minZ);
  const maxDim = Math.max(sizeX, sizeY, sizeZ);
  const cell = Math.max(0.35, maxDim / maxCells);
  const pad = padCells * cell;
  const origin = {
    x: minX - pad,
    y: minY - pad,
    z: minZ - pad,
  };
  const nx = Math.max(4, Math.ceil((sizeX + 2 * pad) / cell));
  const ny = Math.max(4, Math.ceil((sizeY + 2 * pad) / cell));
  const nz = Math.max(4, Math.ceil((sizeZ + 2 * pad) / cell));
  if (nx * ny * nz > 128 * 128 * 128) {
    return null;
  }

  const surface = new Uint8Array(nx * ny * nz);
  const triCount = (triangles.length / 3) | 0;
  for (let t = 0; t < triCount; t += 1) {
    const ia = triangles[t * 3]! * 3;
    const ib = triangles[t * 3 + 1]! * 3;
    const ic = triangles[t * 3 + 2]! * 3;
    stampTriangleSurface(
      surface,
      nx,
      ny,
      nz,
      origin,
      cell,
      vertices[ia]!,
      vertices[ia + 1]!,
      vertices[ia + 2]!,
      vertices[ib]!,
      vertices[ib + 1]!,
      vertices[ib + 2]!,
      vertices[ic]!,
      vertices[ic + 1]!,
      vertices[ic + 2]!,
    );
  }

  const dilated = new Uint8Array(surface);
  for (let k = 0; k < nz; k += 1) {
    for (let j = 0; j < ny; j += 1) {
      for (let i = 0; i < nx; i += 1) {
        if (!surface[i + j * nx + k * nx * ny]) {
          continue;
        }
        for (let dk = -1; dk <= 1; dk += 1) {
          for (let dj = -1; dj <= 1; dj += 1) {
            for (let di = -1; di <= 1; di += 1) {
              const ii = i + di;
              const jj = j + dj;
              const kk = k + dk;
              if (
                ii < 0 ||
                jj < 0 ||
                kk < 0 ||
                ii >= nx ||
                jj >= ny ||
                kk >= nz
              ) {
                continue;
              }
              dilated[ii + jj * nx + kk * nx * ny] = 1;
            }
          }
        }
      }
    }
  }

  const solid = floodFillSolidFromSurface(dilated, nx, ny, nz);
  return { nx, ny, nz, origin, cell, solid };
}

export type SolidifyMeshResult = {
  shape: MeshShape;
  /** True when enclosed voids were filled into a new solid mesh. */
  filledHollow: boolean;
  /** True when volume/AABB says the mesh is a thin shell / open surface. */
  wasHollow: boolean;
  warning?: string;
};

/** Volume fraction of AABB below which a mesh is treated as hollow/shell. */
export const HOLLOW_VOLUME_RATIO = 0.35;

export function meshVolumeRatio(shape: MeshShape): number {
  const volume = shape.volume();
  const box = shape.boundingBox;
  const [[minX, minY, minZ], [maxX, maxY, maxZ]] = box.bounds;
  const aabbVol =
    Math.max(0.01, maxX - minX) *
    Math.max(0.01, maxY - minY) *
    Math.max(0.01, maxZ - minZ);
  if (!Number.isFinite(volume) || volume <= 0) {
    return 0;
  }
  return volume / aabbVol;
}

export function isLikelyHollowMesh(shape: MeshShape): boolean {
  return meshVolumeRatio(shape) < HOLLOW_VOLUME_RATIO;
}

/**
 * Keep triangles whose face normal points away from the AABB center.
 * For a hollow shell that yields the closed outer surface alone.
 */
export function extractOuterShellMeshData(
  vertices: ArrayLike<number>,
  triangles: ArrayLike<number>,
): { vertProperties: Float32Array; triVerts: Uint32Array } | null {
  const vertCount = (vertices.length / 3) | 0;
  const triCount = (triangles.length / 3) | 0;
  if (vertCount < 4 || triCount < 4) {
    return null;
  }

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < vertCount; i += 1) {
    const x = vertices[i * 3]!;
    const y = vertices[i * 3 + 1]!;
    const z = vertices[i * 3 + 2]!;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;

  const kept: number[] = [];
  for (let t = 0; t < triCount; t += 1) {
    const ia = triangles[t * 3]!;
    const ib = triangles[t * 3 + 1]!;
    const ic = triangles[t * 3 + 2]!;
    const ax = vertices[ia * 3]!;
    const ay = vertices[ia * 3 + 1]!;
    const az = vertices[ia * 3 + 2]!;
    const bx = vertices[ib * 3]!;
    const by = vertices[ib * 3 + 1]!;
    const bz = vertices[ib * 3 + 2]!;
    const dx = vertices[ic * 3]!;
    const dy = vertices[ic * 3 + 1]!;
    const dz = vertices[ic * 3 + 2]!;
    const mx = (ax + bx + dx) / 3;
    const my = (ay + by + dy) / 3;
    const mz = (az + bz + dz) / 3;
    let nx = (by - ay) * (dz - az) - (bz - az) * (dy - ay);
    let ny = (bz - az) * (dx - ax) - (bx - ax) * (dz - az);
    let nz = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;
    if (nx * (mx - cx) + ny * (my - cy) + nz * (mz - cz) > 0) {
      kept.push(ia, ib, ic);
    }
  }
  if (kept.length < 12) {
    return null;
  }

  const remap = new Map<number, number>();
  const props: number[] = [];
  const tris: number[] = [];
  for (const old of kept) {
    let next = remap.get(old);
    if (next === undefined) {
      next = remap.size;
      remap.set(old, next);
      props.push(
        vertices[old * 3]!,
        vertices[old * 3 + 1]!,
        vertices[old * 3 + 2]!,
      );
    }
    tris.push(next);
  }
  return {
    vertProperties: new Float32Array(props),
    triVerts: new Uint32Array(tris),
  };
}

function tryManifoldFromTriMesh(
  vertProperties: Float32Array,
  triVerts: Uint32Array,
): MeshShape | null {
  try {
    const api = getManifold();
    const mesh = new api.Mesh({
      numProp: 3,
      vertProperties,
      triVerts,
    });
    const man = api.Manifold.ofMesh(mesh);
    if (man.isEmpty()) {
      return null;
    }
    return new MeshShape(man);
  } catch {
    return null;
  }
}

function tryOuterShellSolid(shape: MeshShape): MeshShape | null {
  const mesh = shape.mesh();
  const data = extractOuterShellMeshData(mesh.vertices, mesh.triangles);
  if (!data) {
    return null;
  }
  const solid = tryManifoldFromTriMesh(data.vertProperties, data.triVerts);
  if (!solid || isLikelyHollowMesh(solid)) {
    return null;
  }
  return solid;
}

function tryVoxelLevelSetSolid(shape: MeshShape): MeshShape | null {
  const mesh = shape.mesh();
  const grid = buildVoxelSolidFromMesh(mesh.vertices, mesh.triangles, {
    maxCells: 112,
  });
  if (!grid) {
    return null;
  }
  const solidCount = grid.solid.reduce((n, v) => n + v, 0);
  if (solidCount === 0) {
    return null;
  }
  // Must fill substantially more than a thin shell.
  const voxelVolume = solidCount * grid.cell * grid.cell * grid.cell;
  const shellVolume = shape.volume();
  if (Number.isFinite(shellVolume) && voxelVolume < shellVolume * 1.5) {
    return null;
  }

  const field = signedDistanceField(grid.solid, grid.nx, grid.ny, grid.nz);
  const { nx, ny, nz, origin, cell } = grid;
  const sample = (x: number, y: number, z: number): number => {
    const fx = (x - origin.x) / cell - 0.5;
    const fy = (y - origin.y) / cell - 0.5;
    const fz = (z - origin.z) / cell - 0.5;
    const i0 = Math.floor(fx);
    const j0 = Math.floor(fy);
    const k0 = Math.floor(fz);
    const tx = fx - i0;
    const ty = fy - j0;
    const tz = fz - k0;
    const at = (i: number, j: number, k: number) => {
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) {
        return cell * 4;
      }
      return field[i + j * nx + k * nx * ny]! * cell;
    };
    let acc = 0;
    for (const [di, wi] of [
      [0, 1 - tx],
      [1, tx],
    ] as const) {
      for (const [dj, wj] of [
        [0, 1 - ty],
        [1, ty],
      ] as const) {
        for (const [dk, wk] of [
          [0, 1 - tz],
          [1, tz],
        ] as const) {
          acc += at(i0 + di, j0 + dj, k0 + dk) * wi * wj * wk;
        }
      }
    }
    return acc;
  };

  try {
    const manifoldApi = getManifold();
    const filled = manifoldApi.Manifold.levelSet(
      (p: [number, number, number]) => sample(p[0], p[1], p[2]),
      {
        min: [origin.x, origin.y, origin.z],
        max: [
          origin.x + nx * cell,
          origin.y + ny * cell,
          origin.z + nz * cell,
        ],
      },
      Math.max(0.25, cell * 0.5),
      0,
    );
    if (filled.isEmpty()) {
      return null;
    }
    let solidShape = new MeshShape(filled);
    try {
      solidShape = solidShape.simplify(0.2);
    } catch {
      // keep unsimplified solid
    }
    if (isLikelyHollowMesh(solidShape)) {
      return null;
    }
    return solidShape;
  } catch {
    return null;
  }
}

function tryHeightfieldSolid(shape: MeshShape): MeshShape | null {
  const mesh = shape.mesh();
  const vertices = mesh.vertices;
  const triangles = mesh.triangles;
  const vertCount = (vertices.length / 3) | 0;
  const triCount = (triangles.length / 3) | 0;
  if (vertCount < 4 || triCount < 1) {
    return null;
  }

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < vertCount; i += 1) {
    const x = vertices[i * 3]!;
    const y = vertices[i * 3 + 1]!;
    const z = vertices[i * 3 + 2]!;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }
  const sizeX = Math.max(0.01, maxX - minX);
  const sizeY = Math.max(0.01, maxY - minY);
  const res = Math.max(64, Math.min(128, Math.round(96)));
  const nx = res;
  const ny = Math.max(
    32,
    Math.min(128, Math.round((sizeY / Math.max(sizeX, 0.01)) * res)),
  );
  if (nx * ny > 180 * 180) {
    return null;
  }
  const dx = sizeX / nx;
  const dy = sizeY / ny;
  const heights = new Float32Array(nx * ny);
  heights.fill(-Infinity);

  // Rasterize triangle max-Z into the XY grid (fills hollow shells from above).
  for (let t = 0; t < triCount; t += 1) {
    const ia = triangles[t * 3]! * 3;
    const ib = triangles[t * 3 + 1]! * 3;
    const ic = triangles[t * 3 + 2]! * 3;
    const ax = vertices[ia]!;
    const ay = vertices[ia + 1]!;
    const az = vertices[ia + 2]!;
    const bx = vertices[ib]!;
    const by = vertices[ib + 1]!;
    const bz = vertices[ib + 2]!;
    const cx = vertices[ic]!;
    const cy = vertices[ic + 1]!;
    const cz = vertices[ic + 2]!;
    const tMinX = Math.min(ax, bx, cx);
    const tMaxX = Math.max(ax, bx, cx);
    const tMinY = Math.min(ay, by, cy);
    const tMaxY = Math.max(ay, by, cy);
    const i0 = Math.max(0, Math.floor((tMinX - minX) / dx));
    const i1 = Math.min(nx - 1, Math.ceil((tMaxX - minX) / dx));
    const j0 = Math.max(0, Math.floor((tMinY - minY) / dy));
    const j1 = Math.min(ny - 1, Math.ceil((tMaxY - minY) / dy));
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-12) {
      continue;
    }
    for (let j = j0; j <= j1; j += 1) {
      const y = minY + (j + 0.5) * dy;
      for (let i = i0; i <= i1; i += 1) {
        const x = minX + (i + 0.5) * dx;
        const w0 = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
        const w1 = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) {
          continue;
        }
        const z = w0 * az + w1 * bz + w2 * cz;
        const idx = i + j * nx;
        if (z > heights[idx]!) {
          heights[idx] = z;
        }
      }
    }
  }

  let valid = 0;
  for (let i = 0; i < heights.length; i += 1) {
    if (Number.isFinite(heights[i]!)) {
      valid += 1;
    }
  }
  if (valid < 8) {
    return null;
  }

  const pad = Math.max(dx, dy) * 0.5;
  const sampleHeight = (x: number, y: number): number => {
    const fx = (x - minX) / dx - 0.5;
    const fy = (y - minY) / dy - 0.5;
    const i0 = Math.floor(fx);
    const j0 = Math.floor(fy);
    if (i0 < -1 || j0 < -1 || i0 >= nx || j0 >= ny) {
      return -Infinity;
    }
    const tx = fx - i0;
    const ty = fy - j0;
    let acc = 0;
    let wsum = 0;
    for (const [di, wi] of [
      [0, 1 - tx],
      [1, tx],
    ] as const) {
      for (const [dj, wj] of [
        [0, 1 - ty],
        [1, ty],
      ] as const) {
        const ii = i0 + di;
        const jj = j0 + dj;
        if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) {
          continue;
        }
        const h = heights[ii + jj * nx]!;
        if (!Number.isFinite(h)) {
          continue;
        }
        const w = wi * wj;
        acc += h * w;
        wsum += w;
      }
    }
    return wsum > 1e-6 ? acc / wsum : -Infinity;
  };

  try {
    const api = getManifold();
    const bottom = minZ - pad * 0.25;
    const filled = api.Manifold.levelSet(
      (p: [number, number, number]) => {
        const h = sampleHeight(p[0], p[1]);
        if (!Number.isFinite(h)) {
          return pad;
        }
        // Inside solid under the top surface, above a flat bottom.
        return Math.max(bottom - p[2], p[2] - h);
      },
      {
        min: [minX - pad, minY - pad, bottom - pad],
        max: [maxX + pad, maxY + pad, maxZ + pad],
      },
      Math.max(0.35, Math.min(dx, dy) * 0.85),
      0,
    );
    if (filled.isEmpty()) {
      return null;
    }
    let solidShape = new MeshShape(filled);
    try {
      solidShape = solidShape.simplify(0.2);
    } catch {
      // keep
    }
    if (isLikelyHollowMesh(solidShape)) {
      return null;
    }
    return solidShape;
  } catch {
    return null;
  }
}

/**
 * Replace an imported STL with a true solid before any layout transforms.
 * Hollow cores: outer shell → heightfield fill → voxel level-set.
 * Callers should fall back to a silhouette prism when this still reports hollow.
 */
export function solidifyMeshShape(shape: MeshShape): SolidifyMeshResult {
  let working = shape;
  try {
    working = shape.simplify(0.15);
  } catch {
    working = shape;
  }

  const wasHollow = isLikelyHollowMesh(working);
  if (!wasHollow) {
    return { shape: working, filledHollow: false, wasHollow: false };
  }

  const outer = tryOuterShellSolid(working);
  if (outer) {
    try {
      return {
        shape: outer.simplify(0.15),
        filledHollow: true,
        wasHollow: true,
      };
    } catch {
      return { shape: outer, filledHollow: true, wasHollow: true };
    }
  }

  // 2.5D fill under the top surface — great for cavity floors on hollow STLs.
  const heightfield = tryHeightfieldSolid(working);
  if (heightfield) {
    return { shape: heightfield, filledHollow: true, wasHollow: true };
  }

  const voxel = tryVoxelLevelSetSolid(working);
  if (voxel) {
    return { shape: voxel, filledHollow: true, wasHollow: true };
  }

  return {
    shape: working,
    filledHollow: false,
    wasHollow: true,
    warning:
      "Hollow STL could not be converted to a solid mesh; using the layout outline as a solid pocket.",
  };
}
