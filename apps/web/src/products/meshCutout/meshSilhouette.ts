import type { MeshLayoutFace, Vec2 } from "@gridfinity-studio/document";
import { meshFootprintPoints } from "@gridfinity-studio/gridfinity";
import { maskToPolygons } from "@gridfinity-studio/vision";

export type Vec3 = { x: number; y: number; z: number };

function isBinaryStl(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 84) {
    return false;
  }
  const view = new DataView(buffer);
  const triangles = view.getUint32(80, true);
  const expected = 84 + triangles * 50;
  if (buffer.byteLength === expected) {
    return true;
  }
  const header = new TextDecoder().decode(new Uint8Array(buffer, 0, 5));
  return !header.toLowerCase().startsWith("solid");
}

/** Sample unique-ish vertices from an STL (stride for large meshes). */
export function sampleStlVertices(
  buffer: ArrayBuffer,
  maxPoints = 12000,
): Vec3[] {
  if (isBinaryStl(buffer)) {
    return sampleBinaryStl(buffer, maxPoints);
  }
  return sampleAsciiStl(new TextDecoder().decode(buffer), maxPoints);
}

/** Sample vertices from interleaved triangle positions (STEP preview mesh). */
export function sampleTrianglePositions(
  positions: Float32Array,
  maxPoints = 12000,
): Vec3[] {
  const vertCount = Math.floor(positions.length / 3);
  if (vertCount <= 0) {
    return [];
  }
  const stride = Math.max(1, Math.ceil(vertCount / maxPoints));
  const points: Vec3[] = [];
  for (let i = 0; i < vertCount; i += stride) {
    const base = i * 3;
    points.push({
      x: positions[base]!,
      y: positions[base + 1]!,
      z: positions[base + 2]!,
    });
  }
  return points;
}

function sampleBinaryStl(buffer: ArrayBuffer, maxPoints: number): Vec3[] {
  const view = new DataView(buffer);
  const triangles = view.getUint32(80, true);
  if (triangles <= 0 || 84 + triangles * 50 > buffer.byteLength) {
    throw new Error("Invalid binary STL");
  }
  const totalVerts = triangles * 3;
  const stride = Math.max(1, Math.ceil(totalVerts / maxPoints));
  const points: Vec3[] = [];
  let offset = 84;
  let index = 0;
  for (let i = 0; i < triangles; i += 1) {
    offset += 12;
    for (let v = 0; v < 3; v += 1) {
      const x = view.getFloat32(offset, true);
      const y = view.getFloat32(offset + 4, true);
      const z = view.getFloat32(offset + 8, true);
      offset += 12;
      if (index % stride === 0) {
        points.push({ x, y, z });
      }
      index += 1;
    }
    offset += 2;
  }
  if (points.length === 0) {
    throw new Error("STL file has no usable geometry");
  }
  return points;
}

function sampleAsciiStl(text: string, maxPoints: number): Vec3[] {
  const re = /vertex\s+([-+eE0-9.]+)\s+([-+eE0-9.]+)\s+([-+eE0-9.]+)/g;
  const all: Vec3[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const x = Number(match[1]);
    const y = Number(match[2]);
    const z = Number(match[3]);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      all.push({ x, y, z });
    }
  }
  if (all.length === 0) {
    throw new Error("ASCII STL has no vertices");
  }
  const stride = Math.max(1, Math.ceil(all.length / maxPoints));
  return all.filter((_, i) => i % stride === 0);
}

export function projectVertex(
  point: Vec3,
  face: MeshLayoutFace,
): Vec2 {
  switch (face) {
    case "front":
      return { x: point.x, y: point.z };
    case "back":
      return { x: -point.x, y: point.z };
    case "left":
      return { x: point.y, y: point.z };
    case "right":
      return { x: -point.y, y: point.z };
    case "top":
      return { x: point.x, y: -point.y };
    case "bottom":
    default:
      return { x: point.x, y: point.y };
  }
}

function cross2(o: Vec2, a: Vec2, b: Vec2): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** Andrew's monotone chain convex hull (fallback). */
export function convexHull2d(points: Vec2[]): Vec2[] {
  const pts = points
    .slice()
    .sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  if (pts.length < 3) {
    return pts;
  }
  const lower: Vec2[] = [];
  for (const p of pts) {
    while (
      lower.length >= 2 &&
      cross2(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0
    ) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Vec2[] = [];
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const p = pts[i]!;
    while (
      upper.length >= 2 &&
      cross2(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0
    ) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  const hull = [...lower, ...upper];
  return hull.length >= 3 ? hull : pts.slice(0, 3);
}

/** Center polygon about origin so layout transform matches mesh cutters. */
export function centerPolygon(points: Vec2[]): Vec2[] {
  if (points.length === 0) {
    return points;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return points.map((p) => ({ x: p.x - cx, y: p.y - cy }));
}

function fillTriangleMask(
  mask: Uint8Array,
  width: number,
  height: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): void {
  const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
  const maxX = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)));
  const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
  const maxY = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy)));
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (Math.abs(area) < 1e-9) {
    // Degenerate — stamp vertices.
    for (const [x, y] of [
      [ax, ay],
      [bx, by],
      [cx, cy],
    ] as const) {
      const ix = Math.round(x);
      const iy = Math.round(y);
      if (ix >= 0 && iy >= 0 && ix < width && iy < height) {
        mask[iy * width + ix] = 1;
      }
    }
    return;
  }
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const w0 = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area;
      const w1 = ((cx - bx) * (y - by) - (cy - by) * (x - bx)) / area;
      const w2 = ((ax - cx) * (y - cy) - (ay - cy) * (x - cx)) / area;
      if (w0 >= -1e-4 && w1 >= -1e-4 && w2 >= -1e-4) {
        mask[y * width + x] = 1;
      }
    }
  }
}

/**
 * Exact orthographic silhouette: rasterize projected triangles, trace the
 * outer contour (keeps concave curves), then convert back to mm.
 */
export function silhouetteFromTriangles(
  positions: Float32Array,
  face: MeshLayoutFace,
  resolution = 448,
): Vec2[] {
  if (positions.length < 9) {
    return [];
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const projected = new Float32Array((positions.length / 3) * 2);
  let w = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const p = projectVertex(
      {
        x: positions[i]!,
        y: positions[i + 1]!,
        z: positions[i + 2]!,
      },
      face,
    );
    projected[w++] = p.x;
    projected[w++] = p.y;
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const spanX = Math.max(0.01, maxX - minX);
  const spanY = Math.max(0.01, maxY - minY);
  const padMm = Math.max(spanX, spanY) * 0.04;
  minX -= padMm;
  minY -= padMm;
  maxX += padMm;
  maxY += padMm;
  const worldW = maxX - minX;
  const worldH = maxY - minY;
  const scale = resolution / Math.max(worldW, worldH);
  const width = Math.max(32, Math.ceil(worldW * scale));
  const height = Math.max(32, Math.ceil(worldH * scale));
  const mask = new Uint8Array(width * height);

  for (let i = 0; i < projected.length; i += 6) {
    const ax = (projected[i]! - minX) * scale;
    const ay = (projected[i + 1]! - minY) * scale;
    const bx = (projected[i + 2]! - minX) * scale;
    const by = (projected[i + 3]! - minY) * scale;
    const cx = (projected[i + 4]! - minX) * scale;
    const cy = (projected[i + 5]! - minY) * scale;
    fillTriangleMask(mask, width, height, ax, ay, bx, by, cx, cy);
  }

  // Pixel epsilon ≈ 0.6–0.9 px keeps curves; map later via 1/scale.
  const polys = maskToPolygons(mask, width, height, {
    simplifyEpsilon: 0.45,
    maxPoints: 512,
    minPoints: 16,
    minVertexSpacing: 0.25,
  });
  if (polys.length === 0) {
    return [];
  }
  let best = polys[0]!;
  let bestArea = 0;
  for (const poly of polys) {
    let area = 0;
    const pts = poly.points;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      area += a.x * b.y - b.x * a.y;
    }
    area = Math.abs(area) * 0.5;
    if (area > bestArea) {
      bestArea = area;
      best = poly;
    }
  }
  const mm = best.points.map((p) => ({
    x: minX + p.x / scale,
    y: minY + p.y / scale,
  }));
  return centerPolygon(mm);
}

/** Vertex-only fallback: dense convex hull (less accurate for concave shapes). */
export function silhouetteForFace(
  vertices: Vec3[],
  face: MeshLayoutFace,
): Vec2[] {
  const projected = vertices.map((v) => projectVertex(v, face));
  return centerPolygon(convexHull2d(projected));
}

export function silhouetteOrFootprint(
  vertices: Vec3[] | null,
  face: MeshLayoutFace,
  bounds: { sizeX: number; sizeY: number; sizeZ: number },
  trianglePositions?: Float32Array | null,
): Vec2[] {
  if (trianglePositions && trianglePositions.length >= 9) {
    const exact = silhouetteFromTriangles(trianglePositions, face);
    if (exact.length >= 3) {
      return exact;
    }
  }
  if (vertices && vertices.length >= 3) {
    const hull = silhouetteForFace(vertices, face);
    if (hull.length >= 3) {
      return hull;
    }
  }
  const footprint =
    face === "front" || face === "back"
      ? { sizeX: bounds.sizeX, sizeY: bounds.sizeZ }
      : face === "left" || face === "right"
        ? { sizeX: bounds.sizeY, sizeY: bounds.sizeZ }
        : { sizeX: bounds.sizeX, sizeY: bounds.sizeY };
  return meshFootprintPoints(footprint, 0);
}

/** Parse binary STL into interleaved triangle positions for previews / silhouettes. */
export function stlTrianglePositions(
  buffer: ArrayBuffer,
  maxTriangles = 40000,
): Float32Array {
  if (!isBinaryStl(buffer)) {
    return new Float32Array();
  }
  const view = new DataView(buffer);
  const triangles = view.getUint32(80, true);
  if (triangles <= 0 || 84 + triangles * 50 > buffer.byteLength) {
    return new Float32Array();
  }
  const stride = Math.max(1, Math.ceil(triangles / maxTriangles));
  const count = Math.ceil(triangles / stride);
  const positions = new Float32Array(count * 9);
  let offset = 84;
  let write = 0;
  for (let i = 0; i < triangles; i += 1) {
    offset += 12;
    if (i % stride === 0) {
      for (let v = 0; v < 3; v += 1) {
        positions[write++] = view.getFloat32(offset, true);
        positions[write++] = view.getFloat32(offset + 4, true);
        positions[write++] = view.getFloat32(offset + 8, true);
        offset += 12;
      }
    } else {
      offset += 36;
    }
    offset += 2;
  }
  return positions.subarray(0, write);
}
