/** Upward, nearly flat faces below the top rim are tool pocket floors. */
const FLOOR_NORMAL_Z = 0.92;
const TOP_CLEARANCE_MM = 0.35;
/** Finger-notch trough faces vary in Z; pocket floors from planar cuts do not. */
const FLOOR_FLAT_TOLERANCE_MM = 0.08;

export function meshMaxZ(positions: Float32Array): number {
  let maxZ = -Infinity;
  for (let i = 2; i < positions.length; i += 3) {
    maxZ = Math.max(maxZ, positions[i]!);
  }
  return Number.isFinite(maxZ) ? maxZ : 0;
}

export function triangleNormal(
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

export function isToolPocketFloor(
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
