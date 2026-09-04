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
  const hw = width / 2;
  const hd = depth / 2;
  const r = Math.max(0, Math.min(radius, hw, hd));
  const points: Vec3[] = [];

  const corners: Array<{
    ox: number;
    oy: number;
    start: number;
  }> = [
    { ox: hw - r, oy: hd - r, start: 0 },
    { ox: -(hw - r), oy: hd - r, start: Math.PI / 2 },
    { ox: -(hw - r), oy: -(hd - r), start: Math.PI },
    { ox: hw - r, oy: -(hd - r), start: (3 * Math.PI) / 2 },
  ];

  for (const corner of corners) {
    for (let s = 0; s <= segmentsPerCorner; s += 1) {
      const t = corner.start + (s / segmentsPerCorner) * (Math.PI / 2);
      points.push({
        x: cx + corner.ox + r * Math.cos(t),
        y: cy + corner.oy + r * Math.sin(t),
        z,
      });
    }
  }
  return points;
}
