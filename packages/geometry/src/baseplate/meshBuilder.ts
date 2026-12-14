import earcut from "earcut";

export type Vec3 = { x: number; y: number; z: number };

export type BuiltMesh = {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
};

/** Mutable triangle mesh accumulator (mm coordinates). */
export class MeshBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly indices: number[] = [];

  addTriangle(a: Vec3, b: Vec3, c: Vec3): void {
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abz = b.z - a.z;
    const acx = c.x - a.x;
    const acy = c.y - a.y;
    const acz = c.z - a.z;
    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    const base = this.positions.length / 3;
    for (const p of [a, b, c]) {
      this.positions.push(p.x, p.y, p.z);
      this.normals.push(nx, ny, nz);
    }
    this.indices.push(base, base + 1, base + 2);
  }

  addQuad(a: Vec3, b: Vec3, c: Vec3, d: Vec3): void {
    this.addTriangle(a, b, c);
    this.addTriangle(a, c, d);
  }

  /** Axis-aligned box from min corner to max corner. */
  addBox(min: Vec3, max: Vec3): void {
    const x0 = min.x;
    const y0 = min.y;
    const z0 = min.z;
    const x1 = max.x;
    const y1 = max.y;
    const z1 = max.z;

    // +Z
    this.addQuad(
      { x: x0, y: y0, z: z1 },
      { x: x1, y: y0, z: z1 },
      { x: x1, y: y1, z: z1 },
      { x: x0, y: y1, z: z1 },
    );
    // -Z
    this.addQuad(
      { x: x0, y: y1, z: z0 },
      { x: x1, y: y1, z: z0 },
      { x: x1, y: y0, z: z0 },
      { x: x0, y: y0, z: z0 },
    );
    // +Y
    this.addQuad(
      { x: x0, y: y1, z: z0 },
      { x: x0, y: y1, z: z1 },
      { x: x1, y: y1, z: z1 },
      { x: x1, y: y1, z: z0 },
    );
    // -Y
    this.addQuad(
      { x: x1, y: y0, z: z0 },
      { x: x1, y: y0, z: z1 },
      { x: x0, y: y0, z: z1 },
      { x: x0, y: y0, z: z0 },
    );
    // +X
    this.addQuad(
      { x: x1, y: y0, z: z0 },
      { x: x1, y: y1, z: z0 },
      { x: x1, y: y1, z: z1 },
      { x: x1, y: y0, z: z1 },
    );
    // -X
    this.addQuad(
      { x: x0, y: y0, z: z1 },
      { x: x0, y: y1, z: z1 },
      { x: x0, y: y1, z: z0 },
      { x: x0, y: y0, z: z0 },
    );
  }

  /**
   * Connect two coplanar-ish polylines (same point count) into a closed wall strip.
   * Polylines are in order; winding should be CCW when viewed from above for outward walls
   * when lower → upper goes up +Z and we want normals pointing outward from a pocket
   * (use reverse strip for pocket interiors).
   */
  addLoftClosed(
    lower: Vec3[],
    upper: Vec3[],
    inwardNormal = false,
  ): void {
    if (lower.length !== upper.length || lower.length < 3) {
      throw new Error("Loft rings must have matching length >= 3");
    }
    const n = lower.length;
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const a = lower[i]!;
      const b = lower[j]!;
      const c = upper[j]!;
      const d = upper[i]!;
      if (inwardNormal) {
        this.addQuad(a, d, c, b);
      } else {
        this.addQuad(a, b, c, d);
      }
    }
  }

  /**
   * Loft only the perimeter edges whose midpoints fall on enabled sides
   * of the outer footprint (`widthMm` × `depthMm`).
   */
  addLoftClosedOnSides(
    lower: Vec3[],
    upper: Vec3[],
    widthMm: number,
    depthMm: number,
    sides: {
      west: boolean;
      east: boolean;
      south: boolean;
      north: boolean;
    },
    inwardNormal = false,
  ): void {
    if (lower.length !== upper.length || lower.length < 3) {
      throw new Error("Loft rings must have matching length >= 3");
    }
    const n = lower.length;
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const a = lower[i]!;
      const b = lower[j]!;
      if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-9) {
        continue;
      }
      const dx = Math.abs(b.x - a.x);
      const dy = Math.abs(b.y - a.y);
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      const side =
        dx >= dy
          ? midY < depthMm * 0.5
            ? "south"
            : "north"
          : midX < widthMm * 0.5
            ? "west"
            : "east";
      if (!sides[side]) {
        continue;
      }
      const c = upper[j]!;
      const d = upper[i]!;
      if (inwardNormal) {
        this.addQuad(a, d, c, b);
      } else {
        this.addQuad(a, b, c, d);
      }
    }
  }

  /** Fan-cap a closed polyline at constant normal hint via first triangle orientation. */
  addPolygonCap(ring: Vec3[], upward: boolean): void {
    if (ring.length < 3) {
      return;
    }
    const anchor = ring[0]!;
    for (let i = 1; i < ring.length - 1; i += 1) {
      const b = ring[i]!;
      const c = ring[i + 1]!;
      if (upward) {
        this.addTriangle(anchor, b, c);
      } else {
        this.addTriangle(anchor, c, b);
      }
    }
  }

  appendMesh(
    mesh: BuiltMesh,
    dx = 0,
    dy = 0,
    dz = 0,
  ): void {
    const vertexOffset = this.positions.length / 3;
    const pos = mesh.positions;
    const nor = mesh.normals;
    for (let i = 0; i < pos.length; i += 3) {
      this.positions.push(pos[i]! + dx, pos[i + 1]! + dy, pos[i + 2]! + dz);
      this.normals.push(nor[i] ?? 0, nor[i + 1] ?? 0, nor[i + 2] ?? 1);
    }
    for (const index of mesh.indices) {
      this.indices.push(index + vertexOffset);
    }
  }

  build(): BuiltMesh {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      indices: new Uint32Array(this.indices),
    };
  }
}

export function roundedRectRing(
  cx: number,
  cy: number,
  width: number,
  depth: number,
  radius: number,
  z: number,
  segmentsPerCorner = 4,
): Vec3[] {
  const r = Math.max(0, Math.min(radius, width / 2, depth / 2));
  return rectRingWithCornerRadii(
    cx,
    cy,
    width,
    depth,
    { ne: r, nw: r, sw: r, se: r },
    z,
    segmentsPerCorner,
  );
}

/** Rectangle ring with independent corner radii (0 = square corner). */
export function rectRingWithCornerRadii(
  cx: number,
  cy: number,
  width: number,
  depth: number,
  radii: { ne: number; nw: number; sw: number; se: number },
  z: number,
  segmentsPerCorner = 4,
): Vec3[] {
  const hw = width / 2;
  const hd = depth / 2;
  const clampR = (radius: number) => Math.max(0, Math.min(radius, hw, hd));
  const ne = clampR(radii.ne);
  const nw = clampR(radii.nw);
  const sw = clampR(radii.sw);
  const se = clampR(radii.se);
  const corners: Array<{ ox: number; oy: number; r: number; start: number }> = [
    { ox: hw - ne, oy: hd - ne, r: ne, start: 0 },
    { ox: -(hw - nw), oy: hd - nw, r: nw, start: Math.PI / 2 },
    { ox: -(hw - sw), oy: -(hd - sw), r: sw, start: Math.PI },
    { ox: hw - se, oy: -(hd - se), r: se, start: (3 * Math.PI) / 2 },
  ];

  const points: Vec3[] = [];
  for (const corner of corners) {
    for (let s = 0; s <= segmentsPerCorner; s += 1) {
      const t = corner.start + (s / segmentsPerCorner) * (Math.PI / 2);
      points.push({
        x: cx + corner.ox + corner.r * Math.cos(t),
        y: cy + corner.oy + corner.r * Math.sin(t),
        z,
      });
    }
  }
  return points;
}

type RingPoint = { x: number; y: number };

/**
 * One vertical wall edge.
 * `inward` points the normal toward the ring interior (holes and pockets).
 * Outer shells pass false.
 */
export function addVerticalWallEdge(
  mb: MeshBuilder,
  a: RingPoint,
  b: RingPoint,
  z0: number,
  z1: number,
  inward: boolean,
): void {
  const lowerA: Vec3 = { x: a.x, y: a.y, z: z0 };
  const lowerB: Vec3 = { x: b.x, y: b.y, z: z0 };
  const upperB: Vec3 = { x: b.x, y: b.y, z: z1 };
  const upperA: Vec3 = { x: a.x, y: a.y, z: z1 };
  if (inward) {
    mb.addQuad(lowerA, upperA, upperB, lowerB);
  } else {
    mb.addQuad(lowerA, lowerB, upperB, upperA);
  }
}

/** Vertical strip around a closed ring. See `addVerticalWallEdge` for `inward`. */
export function addVerticalWalls(
  mb: MeshBuilder,
  ring: RingPoint[],
  z0: number,
  z1: number,
  inward = false,
): void {
  const n = ring.length;
  for (let i = 0; i < n; i += 1) {
    addVerticalWallEdge(mb, ring[i]!, ring[(i + 1) % n]!, z0, z1, inward);
  }
}

/** Flat cap at `z`. Hole rings are reversed so earcut treats them as holes. */
export function addPolygonFace(
  mb: MeshBuilder,
  outerRing: RingPoint[],
  z: number,
  holes: RingPoint[][],
  upward: boolean,
): void {
  if (outerRing.length < 3) {
    return;
  }

  const flat: number[] = [];
  for (const p of outerRing) {
    flat.push(p.x, p.y);
  }
  const holeIndices: number[] = [];

  for (const ring of holes) {
    holeIndices.push(flat.length / 2);
    for (let i = ring.length - 1; i >= 0; i -= 1) {
      const p = ring[i]!;
      flat.push(p.x, p.y);
    }
  }

  const indices = earcut(
    flat,
    holeIndices.length > 0 ? holeIndices : undefined,
    2,
  );
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i]!;
    const ib = indices[i + 1]!;
    const ic = indices[i + 2]!;
    const a: Vec3 = { x: flat[ia * 2]!, y: flat[ia * 2 + 1]!, z };
    const b: Vec3 = { x: flat[ib * 2]!, y: flat[ib * 2 + 1]!, z };
    const c: Vec3 = { x: flat[ic * 2]!, y: flat[ic * 2 + 1]!, z };
    if (upward) {
      mb.addTriangle(a, b, c);
    } else {
      mb.addTriangle(a, c, b);
    }
  }
}
