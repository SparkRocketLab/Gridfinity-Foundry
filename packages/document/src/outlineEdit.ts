import type { Polygon, Vec2 } from "./types.js";
import { nearestClosedEdge } from "./transform2d.js";

export function insertPointOnNearestEdge(ring: Vec2[], point: Vec2): Vec2[] {
  const next = ring.map((p) => ({ x: p.x, y: p.y }));
  if (next.length < 2) {
    next.push({ x: point.x, y: point.y });
    return next;
  }
  const hit = nearestClosedEdge(point, next);
  const index = hit ? hit.edgeIndex + 1 : next.length;
  next.splice(index, 0, { x: point.x, y: point.y });
  return next;
}

export function insertPointOnNearestOutline(
  outlines: Polygon[],
  point: Vec2,
): Polygon[] {
  const copies = outlines.map((o) => ({
    ...o,
    points: o.points.map((p) => ({ x: p.x, y: p.y })),
  }));
  let best = { outlineIndex: 0, edgeIndex: 0, dist: Infinity };
  copies.forEach((outline, oi) => {
    const hit = nearestClosedEdge(point, outline.points);
    if (hit && hit.dist < best.dist) {
      best = { outlineIndex: oi, edgeIndex: hit.edgeIndex, dist: hit.dist };
    }
  });
  const ring = copies[best.outlineIndex];
  if (!ring || ring.points.length < 2) {
    return copies;
  }
  ring.points.splice(best.edgeIndex + 1, 0, { x: point.x, y: point.y });
  return copies;
}

export function removeOutlinePoint(
  ring: Vec2[],
  index: number,
): Vec2[] | null {
  if (ring.length <= 3) {
    return null;
  }
  if (index < 0 || index >= ring.length) {
    return null;
  }
  return ring.filter((_, i) => i !== index).map((p) => ({ x: p.x, y: p.y }));
}
