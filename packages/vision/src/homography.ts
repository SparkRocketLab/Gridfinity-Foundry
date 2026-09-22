import type { Vec2 } from "@gridfinity-studio/document";

/** 3x3 row-major homography. Maps source (image px) → destination (world mm). */
export type Homography = number[];

function solveLinear(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(m[row]![col]!) > Math.abs(m[pivot]![col]!)) {
        pivot = row;
      }
    }
    const swap = m[col]!;
    m[col] = m[pivot]!;
    m[pivot] = swap;
    const diag = m[col]![col]!;
    if (Math.abs(diag) < 1e-12) {
      throw new Error("Homography is degenerate");
    }
    for (let j = col; j <= n; j += 1) {
      m[col]![j]! /= diag;
    }
    for (let row = 0; row < n; row += 1) {
      if (row === col) {
        continue;
      }
      const f = m[row]![col]!;
      for (let j = col; j <= n; j += 1) {
        m[row]![j]! -= f * m[col]![j]!;
      }
    }
  }
  return m.map((row) => row[n]!);
}

/**
 * Direct linear transform from four source points to four destination points.
 */
export function computeHomography(src: Vec2[], dst: Vec2[]): Homography {
  if (src.length !== 4 || dst.length !== 4) {
    throw new Error("Homography requires four point pairs");
  }
  const a: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i += 1) {
    const s = src[i]!;
    const d = dst[i]!;
    a.push([s.x, s.y, 1, 0, 0, 0, -d.x * s.x, -d.x * s.y]);
    b.push(d.x);
    a.push([0, 0, 0, s.x, s.y, 1, -d.y * s.x, -d.y * s.y]);
    b.push(d.y);
  }
  const h = solveLinear(a, b);
  return [...h, 1];
}

export function invertHomography(h: Homography): Homography {
  const [a, b, c, d, e, f, g, i, j] = [
    h[0]!,
    h[1]!,
    h[2]!,
    h[3]!,
    h[4]!,
    h[5]!,
    h[6]!,
    h[7]!,
    h[8]!,
  ];
  const A = e * j - f * i;
  const B = c * i - b * j;
  const C = b * f - c * e;
  const D = f * g - d * j;
  const E = a * j - c * g;
  const F = c * d - a * f;
  const G = d * i - e * g;
  const H = b * g - a * i;
  const I = a * e - b * d;
  const det = a * A + b * D + c * G;
  if (Math.abs(det) < 1e-12) {
    throw new Error("Homography is not invertible");
  }
  return [A, B, C, D, E, F, G, H, I].map((v) => v / det);
}

export function applyHomography(h: Homography, p: Vec2): Vec2 {
  const w = h[6]! * p.x + h[7]! * p.y + h[8]!;
  if (Math.abs(w) < 1e-12) {
    return { x: 0, y: 0 };
  }
  return {
    x: (h[0]! * p.x + h[1]! * p.y + h[2]!) / w,
    y: (h[3]! * p.x + h[4]! * p.y + h[5]!) / w,
  };
}

/** Row-major 3×3 product `a * b`. */
export function multiplyHomography(a: Homography, b: Homography): Homography {
  const out: number[] = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      out.push(
        a[row * 3]! * b[col]! +
          a[row * 3 + 1]! * b[3 + col]! +
          a[row * 3 + 2]! * b[6 + col]!,
      );
    }
  }
  return out;
}

function segmentLength(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Uniform world-mm scale so image points `a` and `b` map to `lengthMm` apart.
 * Applied about the world origin (paper bottom-left).
 */
export function homographyWithKnownLength(
  imageToWorld: Homography,
  a: Vec2,
  b: Vec2,
  lengthMm: number,
): Homography {
  if (!(lengthMm > 0) || !Number.isFinite(lengthMm)) {
    return imageToWorld;
  }
  const worldA = applyHomography(imageToWorld, a);
  const worldB = applyHomography(imageToWorld, b);
  const current = segmentLength(worldA, worldB);
  if (current < 1e-6) {
    return imageToWorld;
  }
  const scale = lengthMm / current;
  return multiplyHomography([scale, 0, 0, 0, scale, 0, 0, 0, 1], imageToWorld);
}

/** Similarity (scale + optional Y flip) from a known-length segment in image pixels. */
export function similarityFromSegment(
  a: Vec2,
  b: Vec2,
  referenceLengthMm: number,
  imageHeightPx: number,
  flipY = true,
): Homography {
  const pixelLen = Math.hypot(b.x - a.x, b.y - a.y);
  if (pixelLen < 1e-6) {
    throw new Error("Reference segment is too short");
  }
  const s = referenceLengthMm / pixelLen;
  if (flipY) {
    return [s, 0, 0, 0, -s, imageHeightPx * s, 0, 0, 1];
  }
  return [s, 0, 0, 0, s, 0, 0, 0, 1];
}

export function mmPerPixelFromSegment(
  a: Vec2,
  b: Vec2,
  referenceLengthMm: number,
): number {
  const pixelLen = Math.hypot(b.x - a.x, b.y - a.y);
  if (pixelLen < 1e-6) {
    throw new Error("Reference segment is too short");
  }
  return referenceLengthMm / pixelLen;
}

export type ImageBuffer = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

/**
 * Perspective-correct warp: destination is a world-mm rectangle sampled at `pxPerMm`.
 */
export function warpImage(
  source: ImageBuffer,
  imageToWorld: Homography,
  worldWidthMm: number,
  worldHeightMm: number,
  pxPerMm = 4,
  maxEdgePx = 1600,
): ImageBuffer {
  const worldToImage = invertHomography(imageToWorld);
  let width = Math.max(1, Math.round(worldWidthMm * pxPerMm));
  let height = Math.max(1, Math.round(worldHeightMm * pxPerMm));
  const scale = Math.min(1, maxEdgePx / Math.max(width, height));
  width = Math.max(1, Math.round(width * scale));
  height = Math.max(1, Math.round(height * scale));
  const data = new Uint8ClampedArray(width * height * 4);
  const sx = worldWidthMm / width;
  const sy = worldHeightMm / height;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const world = {
        x: (x + 0.5) * sx,
        y: worldHeightMm - (y + 0.5) * sy,
      };
      const src = applyHomography(worldToImage, world);
      const ix = Math.round(src.x);
      const iy = Math.round(src.y);
      const dest = (y * width + x) * 4;
      if (ix < 0 || iy < 0 || ix >= source.width || iy >= source.height) {
        data[dest + 3] = 0;
        continue;
      }
      const si = (iy * source.width + ix) * 4;
      data[dest] = source.data[si]!;
      data[dest + 1] = source.data[si + 1]!;
      data[dest + 2] = source.data[si + 2]!;
      data[dest + 3] = source.data[si + 3]!;
    }
  }
  return { width, height, data };
}
