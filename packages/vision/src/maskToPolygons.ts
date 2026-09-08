import type { Polygon, Vec2 } from "@gridfinity-studio/document";

export function ramerDouglasPeucker(points: Vec2[], epsilon: number): Vec2[] {
  if (points.length < 3) {
    return points.map((p) => ({ x: p.x, y: p.y }));
  }
  const first = points[0]!;
  const last = points[points.length - 1]!;
  let maxDist = 0;
  let maxIndex = 0;
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const len = Math.hypot(dx, dy) || 1;
  for (let i = 1; i < points.length - 1; i += 1) {
    const p = points[i]!;
    const dist =
      Math.abs(dy * p.x - dx * p.y + last.x * first.y - last.y * first.x) / len;
    if (dist > maxDist) {
      maxDist = dist;
      maxIndex = i;
    }
  }
  if (maxDist > epsilon) {
    const left = ramerDouglasPeucker(points.slice(0, maxIndex + 1), epsilon);
    const right = ramerDouglasPeucker(points.slice(maxIndex), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

export function convexHull(points: Vec2[]): Vec2[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length <= 2) {
    return pts;
  }
  const cross = (o: Vec2, a: Vec2, b: Vec2) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Vec2[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Vec2[] = [];
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const p = pts[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

function isOn(mask: Uint8Array | Uint8ClampedArray | number[], width: number, height: number, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= width || y >= height) {
    return false;
  }
  return mask[y * width + x]! > 0;
}

const NE8: Array<[number, number]> = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

function simplifyClosed(points: Vec2[], epsilon: number): Vec2[] {
  if (points.length < 4) {
    return points.map((p) => ({ x: p.x, y: p.y }));
  }
  let split = 0;
  let maxDist = -1;
  const first = points[0]!;
  for (let i = 1; i < points.length; i += 1) {
    const d = Math.hypot(points[i]!.x - first.x, points[i]!.y - first.y);
    if (d > maxDist) {
      maxDist = d;
      split = i;
    }
  }
  const left = ramerDouglasPeucker(points.slice(0, split + 1), epsilon);
  const right = ramerDouglasPeucker(
    [...points.slice(split), first],
    epsilon,
  );
  const simplified = [...left.slice(0, -1), ...right.slice(0, -1)];
  if (simplified.length < 3) {
    return points.map((p) => ({ x: p.x, y: p.y }));
  }
  return simplified;
}

function contourSpan(points: Vec2[]): number {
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
  return Math.hypot(maxX - minX, maxY - minY);
}

function collapseCloseVertices(points: Vec2[], minDist: number): Vec2[] {
  if (points.length <= 3 || minDist <= 0) {
    return points;
  }
  const out: Vec2[] = [{ x: points[0]!.x, y: points[0]!.y }];
  for (let i = 1; i < points.length; i += 1) {
    const p = points[i]!;
    const prev = out[out.length - 1]!;
    if (Math.hypot(p.x - prev.x, p.y - prev.y) >= minDist) {
      out.push({ x: p.x, y: p.y });
    }
  }
  if (out.length >= 4) {
    const first = out[0]!;
    const last = out[out.length - 1]!;
    if (Math.hypot(first.x - last.x, first.y - last.y) < minDist) {
      out.pop();
    }
  }
  return out.length >= 3 ? out : points;
}

function simplifyContour(
  points: Vec2[],
  options: {
    simplifyEpsilon?: number;
    maxPoints?: number;
    minPoints?: number;
    minVertexSpacing?: number;
  },
): Vec2[] {
  const span = Math.max(8, contourSpan(points));
  let epsilon = options.simplifyEpsilon ?? Math.max(1.8, span * 0.03);
  let simplified = simplifyClosed(points, epsilon);
  const minPoints = options.minPoints;
  if (minPoints && simplified.length < minPoints) {
    while (simplified.length < minPoints && epsilon > 0.75) {
      epsilon *= 0.72;
      simplified = simplifyClosed(points, epsilon);
    }
  }
  const maxPoints = options.maxPoints;
  if (maxPoints && simplified.length > maxPoints) {
    while (simplified.length > maxPoints && epsilon < span * 0.2) {
      epsilon *= 1.35;
      simplified = simplifyClosed(points, epsilon);
    }
  }
  return collapseCloseVertices(simplified, options.minVertexSpacing ?? 0);
}

/**
 * Moore-neighbor walk of a connected component's outer boundary.
 */
export function maskContour(
  mask: Uint8Array | Uint8ClampedArray | number[],
  width: number,
  height: number,
  startX: number,
  startY: number,
): Vec2[] {
  let x = startX;
  let y = startY;
  const contour: Vec2[] = [{ x: x + 0.5, y: y + 0.5 }];
  let dir = 0;
  for (let step = 0; step < width * height; step += 1) {
    let found = false;
    const searchFrom = (dir + 6) % 8;
    for (let i = 0; i < 8; i += 1) {
      const d = (searchFrom + i) % 8;
      const nx = x + NE8[d]![0]!;
      const ny = y + NE8[d]![1]!;
      if (isOn(mask, width, height, nx, ny)) {
        x = nx;
        y = ny;
        dir = d;
        found = true;
        break;
      }
    }
    if (!found || (x === startX && y === startY)) {
      break;
    }
    contour.push({ x: x + 0.5, y: y + 0.5 });
  }
  return contour;
}

/**
 * Extract simplified polygons from a binary mask (row-major, 0/1).
 * Traces each component's outer contour, then Ramer–Douglas–Peucker.
 */
export function maskToPolygons(
  mask: Uint8Array | Uint8ClampedArray | number[],
  width: number,
  height: number,
  options: {
    simplifyEpsilon?: number;
    maxPoints?: number;
    minPoints?: number;
    minVertexSpacing?: number;
  } = {},
): Polygon[] {
  const seen = new Uint8Array(width * height);
  const polygons: Polygon[] = [];
  let polyIndex = 0;

  const neighbors = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const start = y * width + x;
      if (!mask[start] || seen[start]) {
        continue;
      }
      const stack = [x, y];
      seen[start] = 1;
      let startX = x;
      let startY = y;
      while (stack.length > 0) {
        const cy = stack.pop()!;
        const cx = stack.pop()!;
        if (cy < startY || (cy === startY && cx < startX)) {
          startX = cx;
          startY = cy;
        }
        for (const [dx, dy] of neighbors) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!isOn(mask, width, height, nx, ny)) {
            continue;
          }
          const ni = ny * width + nx;
          if (!seen[ni]) {
            seen[ni] = 1;
            stack.push(nx, ny);
          }
        }
      }
      const contour = maskContour(mask, width, height, startX, startY);
      if (contour.length < 3) {
        continue;
      }
      const simplified = simplifyContour(contour, options);
      if (simplified.length >= 3) {
        polygons.push({
          id: `poly-${polyIndex}`,
          points: simplified,
        });
        polyIndex += 1;
      }
    }
  }
  return polygons;
}
