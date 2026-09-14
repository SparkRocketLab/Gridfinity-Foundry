import polygonClipping from "polygon-clipping";
import type { Vec2 } from "@gridfinity-studio/document";

type ClipRing = Array<[number, number]>;

function closeRing(ring: Vec2[]): ClipRing {
  const pts: ClipRing = ring.map((p) => [p.x, p.y]);
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) {
    pts.push([first[0], first[1]]);
  }
  return pts;
}

function toGeom(ring: Vec2[]): ClipRing[] {
  return [closeRing(ring)];
}

function fromGeom(geom: ClipRing[][]): Vec2[][] {
  return geom.map((poly) => {
    const ring = poly[0] ?? [];
    const points = ring.map(([x, y]) => ({ x, y }));
    if (points.length > 1) {
      const first = points[0]!;
      const last = points[points.length - 1]!;
      if (first.x === last.x && first.y === last.y) {
        points.pop();
      }
    }
    return points;
  }).filter((ring) => ring.length >= 3);
}

export function unionRings(rings: Vec2[][]): Vec2[][] {
  const geoms = rings.filter((ring) => ring.length >= 3).map(toGeom);
  if (geoms.length === 0) {
    return [];
  }
  try {
    const first = geoms[0]!;
    const rest = geoms.slice(1);
    const result = rest.length > 0 ? polygonClipping.union(first, ...rest) : [first];
    return fromGeom(result);
  } catch {
    return rings.filter((ring) => ring.length >= 3);
  }
}

export function differenceRings(ring: Vec2[], cutters: Vec2[][]): Vec2[][] {
  if (ring.length < 3) {
    return [];
  }
  const validCutters = cutters.filter((cut) => cut.length >= 3);
  if (validCutters.length === 0) {
    return [ring];
  }
  try {
    const result = polygonClipping.difference(
      toGeom(ring),
      ...validCutters.map(toGeom),
    );
    return fromGeom(result);
  } catch {
    return [ring];
  }
}

export function intersectRings(ring: Vec2[], clip: Vec2[]): Vec2[][] {
  if (ring.length < 3 || clip.length < 3) {
    return [];
  }
  try {
    const result = polygonClipping.intersection(toGeom(ring), toGeom(clip));
    return fromGeom(result);
  } catch {
    return [];
  }
}
