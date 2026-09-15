import type { Polygon, Transform2D, Vec2 } from "./types.js";

export function invertTransform2D(point: Vec2, transform: Transform2D): Vec2 {
  let x = point.x - transform.translation.x;
  let y = point.y - transform.translation.y;
  const rad = (-transform.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = x * cos - y * sin;
  const ry = x * sin + y * cos;
  x = rx;
  y = ry;
  if (transform.mirrored) {
    x = -x;
  }
  return {
    x: x / (transform.scale.x || 1),
    y: y / (transform.scale.y || 1),
  };
}

export function applyTransform2D(point: Vec2, transform: Transform2D): Vec2 {
  let x = point.x * transform.scale.x;
  let y = point.y * transform.scale.y;
  if (transform.mirrored) {
    x = -x;
  }
  const rad = (transform.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: x * cos - y * sin + transform.translation.x,
    y: x * sin + y * cos + transform.translation.y,
  };
}

export function transformPolygon(
  polygon: Polygon,
  transform: Transform2D,
): Polygon {
  return {
    ...polygon,
    points: polygon.points.map((p) => applyTransform2D(p, transform)),
    holes: polygon.holes?.map((ring) =>
      ring.map((p) => applyTransform2D(p, transform)),
    ),
  };
}

export function closestPointOnSegment(
  point: Vec2,
  a: Vec2,
  b: Vec2,
): { t: number; point: Vec2; dist: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t =
    len2 <= 1e-12
      ? 0
      : Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / len2));
  const closest = { x: a.x + dx * t, y: a.y + dy * t };
  return {
    t,
    point: closest,
    dist: Math.hypot(point.x - closest.x, point.y - closest.y),
  };
}

export function nearestClosedEdge(
  point: Vec2,
  ring: Vec2[],
): { edgeIndex: number; dist: number; closest: Vec2 } | null {
  if (ring.length < 2) {
    return null;
  }
  let best = {
    edgeIndex: 0,
    dist: Infinity,
    closest: ring[0]!,
  };
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const hit = closestPointOnSegment(point, a, b);
    if (hit.dist < best.dist) {
      best = { edgeIndex: i, dist: hit.dist, closest: hit.point };
    }
  }
  return Number.isFinite(best.dist) ? best : null;
}

export function polygonBounds(
  points: Vec2[],
): { minX: number; minY: number; maxX: number; maxY: number } {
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
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  return { minX, minY, maxX, maxY };
}

export function signedArea(points: Vec2[]): number {
  let area = 0;
  const n = points.length;
  for (let i = 0; i < n; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}
