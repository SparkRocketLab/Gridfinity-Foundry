import type { Vec2 } from "./types.js";
import { signedArea } from "./transform2d.js";

function edgeNormal(a: Vec2, b: Vec2, outwardSign: number): Vec2 {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return {
    x: (outwardSign * dy) / len,
    y: (-outwardSign * dx) / len,
  };
}

function vecSub(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

function vecAdd(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

function vecScale(a: Vec2, s: number): Vec2 {
  return { x: a.x * s, y: a.y * s };
}

function cross2(a: Vec2, b: Vec2): number {
  return a.x * b.y - a.y * b.x;
}

function almostSame(a: Vec2, b: Vec2, eps = 1e-7): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) < eps;
}

function perpDist(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-12) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  return Math.abs(dx * (a.y - p.y) - dy * (a.x - p.x)) / len;
}

function simplifyClosed(points: Vec2[], epsilon: number): Vec2[] {
  let pts = dedupeRing(points);
  if (pts.length < 4 || epsilon <= 0) {
    return pts;
  }
  let guard = 0;
  while (pts.length > 3 && guard < 8000) {
    guard += 1;
    const n = pts.length;
    let drop = -1;
    let best = Infinity;
    for (let i = 0; i < n; i += 1) {
      const d = perpDist(
        pts[i]!,
        pts[(i - 1 + n) % n]!,
        pts[(i + 1) % n]!,
      );
      if (d <= epsilon && d < best) {
        best = d;
        drop = i;
      }
    }
    if (drop < 0) {
      break;
    }
    pts = pts.filter((_, i) => i !== drop);
  }
  return collapseShortEdges(pts, Math.min(0.08, epsilon));
}

function collapseShortEdges(points: Vec2[], minLen: number): Vec2[] {
  if (points.length < 3 || minLen <= 0) {
    return points;
  }
  const out: Vec2[] = [];
  for (const p of points) {
    const prev = out[out.length - 1];
    if (out.length === 0 || Math.hypot(p.x - prev!.x, p.y - prev!.y) >= minLen) {
      out.push({ x: p.x, y: p.y });
    }
  }
  if (out.length > 1 && almostSame(out[0]!, out[out.length - 1]!, minLen)) {
    out.pop();
  }
  return out.length >= 3 ? out : points;
}

function dedupeRing(points: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of points) {
    if (out.length === 0 || !almostSame(out[out.length - 1]!, p)) {
      out.push({ x: p.x, y: p.y });
    }
  }
  if (out.length > 1 && almostSame(out[0]!, out[out.length - 1]!)) {
    out.pop();
  }
  return out;
}

function intersectInfinite(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): Vec2 | null {
  const r = vecSub(a2, a1);
  const s = vecSub(b2, b1);
  const den = cross2(r, s);
  if (Math.abs(den) < 1e-12) {
    return null;
  }
  const t = cross2(vecSub(b1, a1), s) / den;
  return vecAdd(a1, vecScale(r, t));
}

function intersectSegments(
  a1: Vec2,
  a2: Vec2,
  b1: Vec2,
  b2: Vec2,
): Vec2 | null {
  const r = vecSub(a2, a1);
  const s = vecSub(b2, b1);
  const den = cross2(r, s);
  if (Math.abs(den) < 1e-12) {
    return null;
  }
  const t = cross2(vecSub(b1, a1), s) / den;
  const u = cross2(vecSub(b1, a1), r) / den;
  if (t > 1e-8 && t < 1 - 1e-8 && u > 1e-8 && u < 1 - 1e-8) {
    return vecAdd(a1, vecScale(r, t));
  }
  return null;
}

function firstProperCrossing(
  points: Vec2[],
): { i: number; j: number; point: Vec2 } | null {
  const n = points.length;
  for (let i = 0; i < n; i += 1) {
    const a1 = points[i]!;
    const a2 = points[(i + 1) % n]!;
    for (let j = i + 2; j < n; j += 1) {
      if (i === 0 && j === n - 1) {
        continue;
      }
      const b1 = points[j]!;
      const b2 = points[(j + 1) % n]!;
      const hit = intersectSegments(a1, a2, b1, b2);
      if (hit) {
        return { i, j, point: hit };
      }
    }
  }
  return null;
}

function ringWalk(
  points: Vec2[],
  fromInclusive: number,
  toInclusive: number,
  join: Vec2,
): Vec2[] {
  const n = points.length;
  const out = [{ x: join.x, y: join.y }];
  let k = ((fromInclusive % n) + n) % n;
  const end = ((toInclusive % n) + n) % n;
  for (let step = 0; step <= n; step += 1) {
    out.push({ x: points[k]!.x, y: points[k]!.y });
    if (k === end) {
      break;
    }
    k = (k + 1) % n;
  }
  return dedupeRing(out);
}

function ringAreaScore(ring: Vec2[], wantPositive: boolean): number {
  if (ring.length < 3) {
    return -1;
  }
  const area = signedArea(ring);
  const matches = wantPositive ? area > 1e-6 : area < -1e-6;
  return matches ? Math.abs(area) : Math.abs(area) * 0.01;
}

function pickSimpleLoop(a: Vec2[], b: Vec2[], wantPositive: boolean): Vec2[] {
  const sa = ringAreaScore(a, wantPositive);
  const sb = ringAreaScore(b, wantPositive);
  return sa >= sb ? a : b;
}

function ensureWinding(points: Vec2[], wantPositive: boolean): Vec2[] {
  const area = signedArea(points);
  if ((wantPositive && area < 0) || (!wantPositive && area > 0)) {
    return [...points].reverse();
  }
  return points;
}

function vertexKey(p: Vec2): string {
  return `${Math.round(p.x * 1e4) / 1e4},${Math.round(p.y * 1e4) / 1e4}`;
}

function paramOnSeg(a: Vec2, b: Vec2, p: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-18) {
    return 0;
  }
  return ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
}

function convexHull(points: Vec2[]): Vec2[] {
  const pts = dedupeRing(points).slice().sort((a, b) =>
    a.x === b.x ? a.y - b.y : a.x - b.x,
  );
  if (pts.length < 3) {
    return pts;
  }
  const lower: Vec2[] = [];
  for (const p of pts) {
    while (
      lower.length >= 2 &&
      cross2(vecSub(lower[lower.length - 1]!, lower[lower.length - 2]!), vecSub(p, lower[lower.length - 1]!)) <= 0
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
      cross2(vecSub(upper[upper.length - 1]!, upper[upper.length - 2]!), vecSub(p, upper[upper.length - 1]!)) <= 0
    ) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return dedupeRing([...lower, ...upper]);
}

function extractOuterRing(points: Vec2[], wantPositive: boolean): Vec2[] {
  const pts = collapseShortEdges(dedupeRing(points), 1e-5);
  if (pts.length < 3) {
    return pts;
  }
  const n = pts.length;
  const onEdge: Array<Array<{ t: number; p: Vec2 }>> = Array.from(
    { length: n },
    (_, i) => [
      { t: 0, p: pts[i]! },
      { t: 1, p: pts[(i + 1) % n]! },
    ],
  );
  let found = false;
  for (let i = 0; i < n; i += 1) {
    const a1 = pts[i]!;
    const a2 = pts[(i + 1) % n]!;
    for (let j = i + 2; j < n; j += 1) {
      if (i === 0 && j === n - 1) {
        continue;
      }
      const b1 = pts[j]!;
      const b2 = pts[(j + 1) % n]!;
      const hit = intersectSegments(a1, a2, b1, b2);
      if (!hit) {
        continue;
      }
      found = true;
      onEdge[i]!.push({ t: paramOnSeg(a1, a2, hit), p: hit });
      onEdge[j]!.push({ t: paramOnSeg(b1, b2, hit), p: hit });
    }
  }
  if (!found) {
    return ensureWinding(pts, wantPositive);
  }

  const nodes = new Map<string, Vec2>();
  const intern = (p: Vec2): Vec2 => {
    const key = vertexKey(p);
    const existing = nodes.get(key);
    if (existing) {
      return existing;
    }
    const snapped = { x: p.x, y: p.y };
    nodes.set(key, snapped);
    return snapped;
  };
  const adj = new Map<string, Set<string>>();
  const addEdge = (a: Vec2, b: Vec2) => {
    const A = intern(a);
    const B = intern(b);
    const ka = vertexKey(A);
    const kb = vertexKey(B);
    if (ka === kb) {
      return;
    }
    if (!adj.has(ka)) {
      adj.set(ka, new Set());
    }
    if (!adj.has(kb)) {
      adj.set(kb, new Set());
    }
    adj.get(ka)!.add(kb);
    adj.get(kb)!.add(ka);
  };
  for (const hits of onEdge) {
    hits.sort((a, b) => a.t - b.t);
    for (let k = 0; k < hits.length - 1; k += 1) {
      addEdge(hits[k]!.p, hits[k + 1]!.p);
    }
  }

  let start: Vec2 | null = null;
  for (const p of nodes.values()) {
    if (
      !start ||
      p.x < start.x - 1e-9 ||
      (Math.abs(p.x - start.x) < 1e-9 && p.y < start.y)
    ) {
      start = p;
    }
  }
  if (!start) {
    return ensureWinding(pts, wantPositive);
  }
  const startKey = vertexKey(start);
  const firstNeighbors = [...(adj.get(startKey) ?? [])];
  if (firstNeighbors.length === 0) {
    return ensureWinding(pts, wantPositive);
  }
  let firstKey = firstNeighbors[0]!;
  let bestAng = Infinity;
  for (const key of firstNeighbors) {
    const q = nodes.get(key)!;
    const ang = Math.atan2(q.y - start.y, q.x - start.x);
    if (ang < bestAng) {
      bestAng = ang;
      firstKey = key;
    }
  }

  const ring: Vec2[] = [start];
  let prevKey = startKey;
  let currKey = firstKey;
  const limit = nodes.size * 4;
  for (let step = 0; step < limit; step += 1) {
    if (currKey === startKey) {
      break;
    }
    const curr = nodes.get(currKey);
    if (!curr) {
      break;
    }
    ring.push(curr);
    const candidates = [...(adj.get(currKey) ?? [])];
    if (candidates.length === 0) {
      break;
    }
    const ordered = candidates
      .map((key) => {
        const q = nodes.get(key)!;
        return { key, ang: Math.atan2(q.y - curr.y, q.x - curr.x) };
      })
      .sort((a, b) => a.ang - b.ang);
    let idx = ordered.findIndex((item) => item.key === prevKey);
    if (idx < 0) {
      idx = 0;
    }
    const next = ordered[(idx + 1) % ordered.length];
    if (!next) {
      break;
    }
    prevKey = currKey;
    currKey = next.key;
  }
  const cleaned = dedupeRing(ring);
  if (cleaned.length < 3) {
    return ensureWinding(pts, wantPositive);
  }
  return ensureWinding(cleaned, wantPositive);
}

function pickExpandedRing(raw: Vec2[], wantPositive: boolean): Vec2[] {
  const clipped = removeSelfIntersections(raw, wantPositive);
  const outer = extractOuterRing(raw, wantPositive);
  const picked = pickSimpleLoop(clipped, outer, wantPositive);
  if (!polygonSelfIntersects(picked) && picked.length >= 3) {
    return picked;
  }
  const hull = convexHull(raw);
  if (hull.length >= 3) {
    return ensureWinding(hull, wantPositive);
  }
  return picked;
}

function removeSelfIntersections(
  points: Vec2[],
  wantPositive: boolean,
  depth = 0,
): Vec2[] {
  const pts = collapseShortEdges(dedupeRing(points), 1e-5);
  if (pts.length < 3 || depth > 48) {
    return pts;
  }
  const hit = firstProperCrossing(pts);
  if (!hit) {
    return ensureWinding(pts, wantPositive);
  }
  const a = removeSelfIntersections(
    ringWalk(pts, hit.i + 1, hit.j, hit.point),
    wantPositive,
    depth + 1,
  );
  const b = removeSelfIntersections(
    ringWalk(pts, hit.j + 1, hit.i, hit.point),
    wantPositive,
    depth + 1,
  );
  return pickSimpleLoop(a, b, wantPositive);
}

function offsetRaw(cleaned: Vec2[], distanceMm: number): Vec2[] {
  const area = signedArea(cleaned);
  const outwardSign = area >= 0 ? 1 : -1;
  const n = cleaned.length;
  const raw: Vec2[] = [];
  const miterLimit = 2.5;
  for (let i = 0; i < n; i += 1) {
    const prev = cleaned[(i - 1 + n) % n]!;
    const cur = cleaned[i]!;
    const next = cleaned[(i + 1) % n]!;
    const n1 = edgeNormal(prev, cur, outwardSign);
    const n2 = edgeNormal(cur, next, outwardSign);
    const turn = cross2(vecSub(cur, prev), vecSub(next, cur)) * outwardSign;
    const convex = turn > 1e-9;
    const p1 = vecAdd(cur, vecScale(n1, distanceMm));
    const p2 = vecAdd(cur, vecScale(n2, distanceMm));
    const e1a = vecAdd(prev, vecScale(n1, distanceMm));
    const e2b = vecAdd(next, vecScale(n2, distanceMm));
    const hit = intersectInfinite(e1a, p1, p2, e2b);
    if (!hit) {
      raw.push(p1);
      if (!almostSame(p1, p2)) {
        raw.push(p2);
      }
      continue;
    }
    const miterLen = Math.hypot(hit.x - cur.x, hit.y - cur.y);
    const miterTooLong = miterLen > Math.abs(distanceMm) * miterLimit;
    if (convex && !miterTooLong) {
      raw.push(hit);
    } else if (!convex && !miterTooLong) {
      raw.push(hit);
    } else {
      raw.push(p1);
      if (!almostSame(p1, p2)) {
        raw.push(p2);
      }
    }
  }
  return raw;
}

/**
 * Offset a closed ring by `distanceMm`. Positive distance expands a
 * counter-clockwise (positive-area) polygon. Self-overlapping offset
 * loops are discarded so only the expanded outer outline remains.
 */
export function offsetPolygon(points: Vec2[], distanceMm: number): Vec2[] {
  const source = dedupeRing(points);
  if (source.length < 3 || distanceMm === 0) {
    return source.map((p) => ({ x: p.x, y: p.y }));
  }
  const wantPositive = signedArea(source) >= 0;
  const epsilon = Math.min(0.4, Math.max(0.12, Math.abs(distanceMm) * 0.15));
  const cleaned = simplifyClosed(source, epsilon);
  const ring = cleaned.length >= 3 ? cleaned : source;
  let grown = pickExpandedRing(offsetRaw(ring, distanceMm), wantPositive);
  if (polygonSelfIntersects(grown)) {
    const fallback = simplifyClosed(
      source,
      Math.max(epsilon, Math.abs(distanceMm) * 0.35),
    );
    const retry = fallback.length >= 3 ? fallback : source;
    grown = pickExpandedRing(offsetRaw(retry, distanceMm), wantPositive);
  }
  const simplified = simplifyClosed(
    grown,
    Math.min(1.2, Math.max(0.2, Math.abs(distanceMm) * 0.4)),
  );
  const result = simplified.length >= 3 ? simplified : grown;
  return polygonSelfIntersects(result)
    ? convexHull(grown)
    : ensureWinding(result, wantPositive);
}

export function polygonSelfIntersects(points: Vec2[]): boolean {
  return firstProperCrossing(dedupeRing(points)) !== null;
}

export function pointInPolygon(p: Vec2, ring: Vec2[]): boolean {
  let inside = false;
  const n = ring.length;
  for (let i = 0, j = n - 1; i < n; j = i, i += 1) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y) {
      const x = ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || 1e-12) + a.x;
      if (p.x < x) {
        inside = !inside;
      }
    }
  }
  return inside;
}

export function polygonsOverlap(a: Vec2[], b: Vec2[]): boolean {
  const aa = dedupeRing(a);
  const bb = dedupeRing(b);
  if (aa.length < 3 || bb.length < 3) {
    return false;
  }
  for (let i = 0; i < aa.length; i += 1) {
    for (let j = 0; j < bb.length; j += 1) {
      if (
        intersectSegments(
          aa[i]!,
          aa[(i + 1) % aa.length]!,
          bb[j]!,
          bb[(j + 1) % bb.length]!,
        )
      ) {
        return true;
      }
    }
  }
  return pointInPolygon(aa[0]!, bb) || pointInPolygon(bb[0]!, aa);
}
