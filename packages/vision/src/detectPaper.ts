import type { Vec2 } from "@gridfinity-studio/document";
import { convexHull, ramerDouglasPeucker } from "./maskToPolygons.js";
import type { RasterImage } from "./types.js";

export type DetectPaperResult = {
  /** Image-pixel corners: bottom-left, then clockwise. */
  corners: Vec2[];
  confidence: number;
};

const NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function luminance(data: Uint8ClampedArray, i: number): number {
  return 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
}

function downscaleGray(
  image: RasterImage,
  maxSide: number,
): { gray: Uint8Array; width: number; height: number; scaleX: number; scaleY: number } {
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const gray = new Uint8Array(width * height);
  const scaleX = image.width / width;
  const scaleY = image.height / height;
  for (let y = 0; y < height; y += 1) {
    const srcY0 = Math.floor(y * scaleY);
    const srcY1 = Math.max(srcY0 + 1, Math.min(image.height, Math.floor((y + 1) * scaleY)));
    for (let x = 0; x < width; x += 1) {
      const srcX0 = Math.floor(x * scaleX);
      const srcX1 = Math.max(srcX0 + 1, Math.min(image.width, Math.floor((x + 1) * scaleX)));
      let sum = 0;
      let count = 0;
      for (let sy = srcY0; sy < srcY1; sy += 1) {
        for (let sx = srcX0; sx < srcX1; sx += 1) {
          sum += luminance(image.data, (sy * image.width + sx) * 4);
          count += 1;
        }
      }
      gray[y * width + x] = Math.round(sum / Math.max(1, count));
    }
  }
  return { gray, width, height, scaleX, scaleY };
}

function blurGray(gray: Uint8Array, width: number, height: number): Uint8Array {
  const out = new Uint8Array(gray.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) {
          continue;
        }
        for (let dx = -1; dx <= 1; dx += 1) {
          const xx = x + dx;
          if (xx < 0 || xx >= width) {
            continue;
          }
          sum += gray[yy * width + xx]!;
          count += 1;
        }
      }
      out[y * width + x] = Math.round(sum / count);
    }
  }
  return out;
}

function otsuThreshold(gray: Uint8Array): number {
  const hist = new Array<number>(256).fill(0);
  for (const v of gray) {
    hist[v]! += 1;
  }
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i += 1) {
    sum += i * hist[i]!;
  }
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let bestT = 127;
  for (let t = 0; t < 256; t += 1) {
    wB += hist[t]!;
    if (wB === 0) {
      continue;
    }
    const wF = total - wB;
    if (wF === 0) {
      break;
    }
    sumB += t * hist[t]!;
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      bestT = t;
    }
  }
  return bestT;
}

function largestBrightComponent(
  gray: Uint8Array,
  width: number,
  height: number,
  threshold: number,
): { mask: Uint8Array; count: number } {
  const mask = new Uint8Array(width * height);
  const seen = new Uint8Array(width * height);
  let bestCount = 0;
  let bestId = 0;
  let nextId = 1;
  const counts = [0];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const start = y * width + x;
      if (gray[start]! < threshold || seen[start]) {
        continue;
      }
      const id = nextId;
      nextId += 1;
      let count = 0;
      const stack = [x, y];
      seen[start] = 1;
      while (stack.length > 0) {
        const cy = stack.pop()!;
        const cx = stack.pop()!;
        const idx = cy * width + cx;
        mask[idx] = id;
        count += 1;
        for (const [dx, dy] of NEIGHBORS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
            continue;
          }
          const ni = ny * width + nx;
          if (seen[ni] || gray[ni]! < threshold) {
            continue;
          }
          seen[ni] = 1;
          stack.push(nx, ny);
        }
      }
      counts.push(count);
      if (count > bestCount) {
        bestCount = count;
        bestId = id;
      }
    }
  }
  const binary = new Uint8Array(width * height);
  if (bestId === 0) {
    return { mask: binary, count: 0 };
  }
  for (let i = 0; i < mask.length; i += 1) {
    binary[i] = mask[i] === bestId ? 1 : 0;
  }
  return { mask: binary, count: bestCount };
}

function fillHoles(mask: Uint8Array, width: number, height: number): Uint8Array {
  const outside = new Uint8Array(width * height);
  const stack: number[] = [];
  const pushIfEmpty = (x: number, y: number) => {
    const i = y * width + x;
    if (mask[i] || outside[i]) {
      return;
    }
    outside[i] = 1;
    stack.push(x, y);
  };
  for (let x = 0; x < width; x += 1) {
    pushIfEmpty(x, 0);
    pushIfEmpty(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    pushIfEmpty(0, y);
    pushIfEmpty(width - 1, y);
  }
  while (stack.length > 0) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    for (const [dx, dy] of NEIGHBORS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
        continue;
      }
      pushIfEmpty(nx, ny);
    }
  }
  const filled = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i += 1) {
    filled[i] = mask[i] || !outside[i] ? 1 : 0;
  }
  return filled;
}

function boundaryPoints(
  mask: Uint8Array,
  width: number,
  height: number,
): Vec2[] {
  const points: Vec2[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) {
        continue;
      }
      let edge = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      if (!edge) {
        for (const [dx, dy] of NEIGHBORS) {
          if (!mask[(y + dy) * width + (x + dx)]) {
            edge = true;
            break;
          }
        }
      }
      if (edge) {
        points.push({ x: x + 0.5, y: y + 0.5 });
      }
    }
  }
  return points;
}

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function clampPointToImage(p: Vec2, width: number, height: number): Vec2 {
  return {
    x: Math.min(Math.max(p.x, 0), Math.max(0, width - 1)),
    y: Math.min(Math.max(p.y, 0), Math.max(0, height - 1)),
  };
}

function polygonArea(points: Vec2[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

function turningAngle(prev: Vec2, p: Vec2, next: Vec2): number {
  const ax = p.x - prev.x;
  const ay = p.y - prev.y;
  const bx = next.x - p.x;
  const by = next.y - p.y;
  return Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
}

function sharpestFour(hull: Vec2[]): Vec2[] {
  if (hull.length <= 4) {
    return hull.map((p) => ({ x: p.x, y: p.y }));
  }
  const scored = hull.map((p, i) => ({
    i,
    turn: turningAngle(
      hull[(i + hull.length - 1) % hull.length]!,
      p,
      hull[(i + 1) % hull.length]!,
    ),
  }));
  scored.sort((a, b) => b.turn - a.turn);
  return scored
    .slice(0, 4)
    .map((s) => s.i)
    .sort((a, b) => a - b)
    .map((i) => ({ x: hull[i]!.x, y: hull[i]!.y }));
}

function lineFromPoints(points: Vec2[]): { origin: Vec2; dir: Vec2 } | null {
  if (points.length < 2) {
    return null;
  }
  let cx = 0;
  let cy = 0;
  for (const p of points) {
    cx += p.x;
    cy += p.y;
  }
  cx /= points.length;
  cy /= points.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of points) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const dir = { x: Math.cos(angle), y: Math.sin(angle) };
  if (Math.hypot(dir.x, dir.y) < 1e-9) {
    return null;
  }
  return { origin: { x: cx, y: cy }, dir };
}

function intersectLines(
  a: { origin: Vec2; dir: Vec2 },
  b: { origin: Vec2; dir: Vec2 },
): Vec2 | null {
  const cross = a.dir.x * b.dir.y - a.dir.y * b.dir.x;
  if (Math.abs(cross) < 1e-8) {
    return null;
  }
  const t =
    ((b.origin.x - a.origin.x) * b.dir.y - (b.origin.y - a.origin.y) * b.dir.x) /
    cross;
  return {
    x: a.origin.x + t * a.dir.x,
    y: a.origin.y + t * a.dir.y,
  };
}

function dropWeakestVertex(points: Vec2[]): Vec2[] {
  if (points.length <= 4) {
    return points;
  }
  let minI = 0;
  let minTurn = Infinity;
  for (let i = 0; i < points.length; i += 1) {
    const turn = turningAngle(
      points[(i + points.length - 1) % points.length]!,
      points[i]!,
      points[(i + 1) % points.length]!,
    );
    if (turn < minTurn) {
      minTurn = turn;
      minI = i;
    }
  }
  return points.filter((_, i) => i !== minI);
}

function hullToQuad(hull: Vec2[], size: number): Vec2[] | null {
  if (hull.length < 4) {
    return null;
  }
  const cx = hull.reduce((s, p) => s + p.x, 0) / hull.length;
  const cy = hull.reduce((s, p) => s + p.y, 0) / hull.length;
  let start = 0;
  let bestD = -1;
  for (let i = 0; i < hull.length; i += 1) {
    const d = Math.hypot(hull[i]!.x - cx, hull[i]!.y - cy);
    if (d > bestD) {
      bestD = d;
      start = i;
    }
  }
  const rotated = [...hull.slice(start), ...hull.slice(0, start)];
  let simplified = rotated;
  for (
    let eps = Math.max(0.8, size * 0.008);
    eps < size * 0.4;
    eps *= 1.15
  ) {
    const next = ramerDouglasPeucker(rotated, eps);
    if (next.length >= 4) {
      simplified = next;
    }
    if (next.length === 4) {
      simplified = next;
      break;
    }
    if (next.length < 4) {
      break;
    }
  }
  while (simplified.length > 4) {
    simplified = dropWeakestVertex(simplified);
  }
  if (simplified.length !== 4) {
    const four = sharpestFour(hull);
    if (four.length !== 4) {
      return null;
    }
    simplified = four;
  }
  return fitQuadFromHull(simplified, hull);
}

function pointLineDist(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len;
}

function fitQuadFromHull(corners: Vec2[], hull: Vec2[]): Vec2[] | null {
  const ordered = orderPaperCorners(corners);
  const lines: Array<{ origin: Vec2; dir: Vec2 }> = [];
  for (let i = 0; i < 4; i += 1) {
    const a = ordered[i]!;
    const b = ordered[(i + 1) % 4]!;
    const assigned: Vec2[] = [];
    for (const p of hull) {
      let best = 0;
      let bestD = Infinity;
      for (let e = 0; e < 4; e += 1) {
        const d = pointLineDist(p, ordered[e]!, ordered[(e + 1) % 4]!);
        if (d < bestD) {
          bestD = d;
          best = e;
        }
      }
      if (best === i) {
        assigned.push(p);
      }
    }
    const fitted =
      lineFromPoints(assigned.length >= 2 ? assigned : [a, b]) ??
      lineFromPoints([a, b]);
    if (!fitted) {
      return ordered;
    }
    lines.push(fitted);
  }
  const refined: Vec2[] = [];
  for (let i = 0; i < 4; i += 1) {
    const hit = intersectLines(lines[(i + 3) % 4]!, lines[i]!);
    if (!hit) {
      return ordered;
    }
    refined.push(hit);
  }
  return orderPaperCorners(refined);
}

function sobelMagnitude(
  gray: Uint8Array,
  width: number,
  height: number,
): Float32Array {
  const mag = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const gx =
        -gray[i - width - 1]! +
        gray[i - width + 1]! -
        2 * gray[i - 1]! +
        2 * gray[i + 1]! -
        gray[i + width - 1]! +
        gray[i + width + 1]!;
      const gy =
        -gray[i - width - 1]! -
        2 * gray[i - width]! -
        gray[i - width + 1]! +
        gray[i + width - 1]! +
        2 * gray[i + width]! +
        gray[i + width + 1]!;
      mag[i] = Math.hypot(gx, gy);
    }
  }
  return mag;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1]! + sorted[mid]!) / 2;
  }
  return sorted[mid]!;
}

function robustLineFromPoints(points: Vec2[]): { origin: Vec2; dir: Vec2 } | null {
  const initial = lineFromPoints(points);
  if (!initial || points.length < 4) {
    return initial;
  }
  const inliers = points.filter((p) => {
    const vx = p.x - initial.origin.x;
    const vy = p.y - initial.origin.y;
    const cross = Math.abs(vx * initial.dir.y - vy * initial.dir.x);
    return cross <= 3.5;
  });
  if (inliers.length >= 4) {
    return lineFromPoints(inliers) ?? initial;
  }
  return initial;
}

function snapQuadToEdges(
  corners: Vec2[],
  mag: Float32Array,
  width: number,
  height: number,
): Vec2[] {
  const ordered = orderPaperCorners(corners);
  const cx = ordered.reduce((s, p) => s + p.x, 0) / 4;
  const cy = ordered.reduce((s, p) => s + p.y, 0) / 4;
  const search = Math.max(6, Math.round(Math.min(width, height) * 0.1));
  const lines: Array<{ origin: Vec2; dir: Vec2 }> = [];
  for (let i = 0; i < 4; i += 1) {
    const a = ordered[i]!;
    const b = ordered[(i + 1) % 4]!;
    const len = dist(a, b) || 1;
    let nx = -(b.y - a.y) / len;
    let ny = (b.x - a.x) / len;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (nx * (mx - cx) + ny * (my - cy) < 0) {
      nx = -nx;
      ny = -ny;
    }
    const samples: Vec2[] = [];
    const ks: number[] = [];
    const steps = Math.max(16, Math.round(len / 3));
    for (let s = 1; s < steps; s += 1) {
      const t = s / steps;
      if (t < 0.28 || t > 0.72) {
        continue;
      }
      const px = a.x + (b.x - a.x) * t;
      const py = a.y + (b.y - a.y) * t;
      const profile: number[] = [];
      const offsets: number[] = [];
      for (let k = search; k >= -search; k -= 1) {
        const x = Math.round(px - nx * k);
        const y = Math.round(py - ny * k);
        offsets.push(k);
        if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) {
          profile.push(0);
        } else {
          profile.push(mag[y * width + x]!);
        }
      }
      let bestK: number | null = null;
      const peakFloor = Math.max(8, Math.max(...profile) * 0.28);
      for (let iProf = 1; iProf < profile.length - 1; iProf += 1) {
        const m = profile[iProf]!;
        if (m > peakFloor && m >= profile[iProf - 1]! && m >= profile[iProf + 1]!) {
          bestK = offsets[iProf]!;
          break;
        }
      }
      if (bestK === null) {
        continue;
      }
      ks.push(bestK);
      samples.push({ x: px - nx * bestK, y: py - ny * bestK });
    }
    if (ks.length >= 4) {
      const kMed = median(ks);
      const centered = samples.filter((_, idx) => Math.abs(ks[idx]! - kMed) <= 6);
      if (centered.length >= 4) {
        samples.length = 0;
        samples.push(...centered);
      }
    }
    const fitted =
      robustLineFromPoints(samples.length >= 4 ? samples : [a, b]) ??
      lineFromPoints([a, b]);
    if (!fitted) {
      return ordered;
    }
    lines.push(fitted);
  }
  const refined: Vec2[] = [];
  for (let i = 0; i < 4; i += 1) {
    const hit = intersectLines(lines[(i + 3) % 4]!, lines[i]!);
    if (!hit || !Number.isFinite(hit.x) || !Number.isFinite(hit.y)) {
      return ordered;
    }
    refined.push(clampPointToImage(hit, width, height));
  }
  return orderPaperCorners(refined);
}

function cornersAreDistinct(corners: Vec2[], minSep: number): boolean {
  for (let i = 0; i < corners.length; i += 1) {
    for (let j = i + 1; j < corners.length; j += 1) {
      if (dist(corners[i]!, corners[j]!) < minSep) {
        return false;
      }
    }
  }
  return true;
}

function countBorderCorners(
  corners: Vec2[],
  width: number,
  height: number,
  margin = 4,
): number {
  return corners.filter(
    (p) =>
      p.x < margin ||
      p.y < margin ||
      p.x > width - margin ||
      p.y > height - margin,
  ).length;
}

function maskLuminance(
  gray: Uint8Array,
  mask: Uint8Array,
): { inside: number; outside: number } {
  let inSum = 0;
  let inN = 0;
  let outSum = 0;
  let outN = 0;
  for (let i = 0; i < gray.length; i += 1) {
    if (mask[i]) {
      inSum += gray[i]!;
      inN += 1;
    } else {
      outSum += gray[i]!;
      outN += 1;
    }
  }
  return {
    inside: inN ? inSum / inN : 0,
    outside: outN ? outSum / outN : 0,
  };
}

/**
 * Image Y-down: bottom-left, bottom-right, top-right, top-left.
 */
export function orderPaperCorners(points: Vec2[]): Vec2[] {
  if (points.length !== 4) {
    throw new Error("Paper calibration needs four corners");
  }
  const cx = points.reduce((s, p) => s + p.x, 0) / 4;
  const cy = points.reduce((s, p) => s + p.y, 0) / 4;
  const sorted = [...points].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
  );
  let blIndex = 0;
  let best = Infinity;
  for (let i = 0; i < 4; i += 1) {
    const p = sorted[i]!;
    const score = p.x - p.y;
    if (score < best) {
      best = score;
      blIndex = i;
    }
  }
  return [0, 1, 2, 3].map((k) => {
    const p = sorted[(blIndex - k + 4) % 4]!;
    return { x: p.x, y: p.y };
  });
}

export function orientPaperCorners(
  corners: Vec2[],
  widthMm: number,
  heightMm: number,
): Vec2[] {
  const ordered = orderPaperCorners(corners);
  const paperAspect = widthMm / heightMm;
  let best = ordered;
  let bestScore = Infinity;
  for (let rot = 0; rot < 4; rot += 1) {
    const c = [
      ordered[rot]!,
      ordered[(rot + 1) % 4]!,
      ordered[(rot + 2) % 4]!,
      ordered[(rot + 3) % 4]!,
    ];
    const aspect = dist(c[0]!, c[1]!) / Math.max(1e-6, dist(c[0]!, c[3]!));
    const score = Math.abs(Math.log(aspect / paperAspect));
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best.map((p) => ({ x: p.x, y: p.y }));
}

function scoreQuad(
  corners: Vec2[],
  width: number,
  height: number,
  hullArea: number,
  luminance: { inside: number; outside: number },
): number {
  if (!cornersAreDistinct(corners, Math.min(width, height) * 0.08)) {
    return 0;
  }
  if (luminance.inside < 120 || luminance.inside < luminance.outside + 18) {
    return 0;
  }
  const area = polygonArea(corners);
  const areaRatio = area / Math.max(1, width * height);
  const rectangularity = hullArea > 1 ? Math.min(1, area / hullArea) : 0;
  const angles = corners.map((p, i) =>
    turningAngle(
      corners[(i + 3) % 4]!,
      p,
      corners[(i + 1) % 4]!,
    ),
  );
  const angleScore =
    angles.reduce((s, a) => s + (1 - Math.min(1, Math.abs(a - Math.PI / 2) / (Math.PI / 2))), 0) /
    4;
  if (areaRatio < 0.18) {
    return 0;
  }
  const onBorder = countBorderCorners(corners, width, height);
  if (onBorder >= 3 && areaRatio < 0.9) {
    return 0;
  }
  for (const a of angles) {
    if (a < (35 * Math.PI) / 180 || a > (145 * Math.PI) / 180) {
      return 0;
    }
  }
  const edges = [0, 1, 2, 3].map((i) => dist(corners[i]!, corners[(i + 1) % 4]!));
  const minEdge = Math.min(...edges);
  const maxEdge = Math.max(...edges);
  if (minEdge < maxEdge * 0.25) {
    return 0;
  }
  const opposite =
    Math.min(edges[0]!, edges[2]!) / Math.max(edges[0]!, edges[2]!) +
    Math.min(edges[1]!, edges[3]!) / Math.max(edges[1]!, edges[3]!);
  if (opposite / 2 < 0.45) {
    return 0;
  }
  return 0.35 * Math.min(1, areaRatio / 0.35) + 0.35 * rectangularity + 0.3 * angleScore;
}

function cornersFromMask(
  mask: Uint8Array,
  gray: Uint8Array,
  mag: Float32Array,
  width: number,
  height: number,
): { corners: Vec2[]; confidence: number } | null {
  const filled = fillHoles(mask, width, height);
  const boundary = boundaryPoints(filled, width, height);
  if (boundary.length < 4) {
    return null;
  }
  const hull = convexHull(boundary);
  const quad = hullToQuad(hull, Math.min(width, height));
  if (!quad || quad.length !== 4) {
    return null;
  }
  const snapped = snapQuadToEdges(quad, mag, width, height);
  const ordered = orderPaperCorners(snapped);
  const confidence = scoreQuad(
    ordered,
    width,
    height,
    Math.max(polygonArea(hull), polygonArea(ordered)),
    maskLuminance(gray, filled),
  );
  if (confidence < 0.48) {
    return null;
  }
  return { corners: ordered, confidence };
}

export function detectPaperCorners(
  image: RasterImage,
  options: {
    widthMm?: number;
    heightMm?: number;
    maxSide?: number;
  } = {},
): DetectPaperResult | null {
  if (image.width < 8 || image.height < 8) {
    return null;
  }
  const { gray, width, height, scaleX, scaleY } = downscaleGray(
    image,
    options.maxSide ?? 360,
  );
  const blurred = blurGray(gray, width, height);
  const mag = sobelMagnitude(blurred, width, height);
  const otsu = otsuThreshold(blurred);
  const thresholds = [otsu, Math.min(254, otsu + 18), Math.min(254, otsu + 36)];
  let best: { corners: Vec2[]; confidence: number } | null = null;
  for (const t of thresholds) {
    const { mask, count } = largestBrightComponent(blurred, width, height, t);
    if (count < width * height * 0.18) {
      continue;
    }
    const found = cornersFromMask(mask, blurred, mag, width, height);
    if (found && (!best || found.confidence > best.confidence)) {
      best = found;
    }
  }
  if (!best) {
    return null;
  }
  let corners = best.corners.map((p) =>
    clampPointToImage(
      { x: p.x * scaleX, y: p.y * scaleY },
      image.width,
      image.height,
    ),
  );
  if (options.widthMm && options.heightMm) {
    corners = orientPaperCorners(corners, options.widthMm, options.heightMm).map(
      (p) => clampPointToImage(p, image.width, image.height),
    );
    const aspect =
      dist(corners[0]!, corners[1]!) / Math.max(1e-6, dist(corners[0]!, corners[3]!));
    const paperAspect = options.widthMm / options.heightMm;
    if (Math.abs(Math.log(aspect / paperAspect)) > 0.4) {
      return null;
    }
  }
  return { corners, confidence: best.confidence };
}
