import type { Polygon, Vec2 } from "@gridfinity-studio/document";
import { floodFillTrace } from "./floodFill.js";
import type { RasterImage } from "./types.js";

export type DetectedTool = {
  polygon: Polygon;
  confidence: number;
};

function luminance(data: Uint8ClampedArray, i: number): number {
  return 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
}

function downscale(
  image: RasterImage,
  maxSide: number,
): { image: RasterImage; scaleX: number; scaleY: number } {
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  if (scale >= 1) {
    return { image, scaleX: 1, scaleY: 1 };
  }
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const data = new Uint8ClampedArray(width * height * 4);
  const scaleX = image.width / width;
  const scaleY = image.height / height;
  for (let y = 0; y < height; y += 1) {
    const srcY0 = Math.floor(y * scaleY);
    const srcY1 = Math.max(srcY0 + 1, Math.min(image.height, Math.floor((y + 1) * scaleY)));
    for (let x = 0; x < width; x += 1) {
      const srcX0 = Math.floor(x * scaleX);
      const srcX1 = Math.max(srcX0 + 1, Math.min(image.width, Math.floor((x + 1) * scaleX)));
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let sy = srcY0; sy < srcY1; sy += 1) {
        for (let sx = srcX0; sx < srcX1; sx += 1) {
          const i = (sy * image.width + sx) * 4;
          r += image.data[i]!;
          g += image.data[i + 1]!;
          b += image.data[i + 2]!;
          n += 1;
        }
      }
      const o = (y * width + x) * 4;
      data[o] = r / n;
      data[o + 1] = g / n;
      data[o + 2] = b / n;
      data[o + 3] = 255;
    }
  }
  return { image: { width, height, data }, scaleX, scaleY };
}

export function pointInPolygon(point: Vec2, ring: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const a = ring[i]!;
    const b = ring[j]!;
    const intersects =
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y + 1e-9) + a.x;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

function insetQuad(corners: Vec2[], amount: number): Vec2[] {
  const cx = corners.reduce((s, p) => s + p.x, 0) / corners.length;
  const cy = corners.reduce((s, p) => s + p.y, 0) / corners.length;
  return corners.map((p) => ({
    x: p.x + (cx - p.x) * amount,
    y: p.y + (cy - p.y) * amount,
  }));
}

function samplePaper(
  image: RasterImage,
  inside: (x: number, y: number) => boolean,
): { r: number; g: number; b: number; luma: number; count: number } {
  const samples: number[] = [];
  for (let y = 0; y < image.height; y += 2) {
    for (let x = 0; x < image.width; x += 2) {
      if (!inside(x, y)) {
        continue;
      }
      samples.push(luminance(image.data, (y * image.width + x) * 4));
    }
  }
  samples.sort((a, b) => a - b);
  const floor = samples[Math.floor((samples.length - 1) * 0.72)] ?? 200;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = 0; y < image.height; y += 2) {
    for (let x = 0; x < image.width; x += 2) {
      if (!inside(x, y)) {
        continue;
      }
      const i = (y * image.width + x) * 4;
      const luma = luminance(image.data, i);
      if (luma < floor) {
        continue;
      }
      r += image.data[i]!;
      g += image.data[i + 1]!;
      b += image.data[i + 2]!;
      n += 1;
    }
  }
  if (n === 0) {
    return { r: 236, g: 236, b: 236, luma: 236, count: 0 };
  }
  r /= n;
  g /= n;
  b /= n;
  return { r, g, b, luma: 0.2126 * r + 0.7152 * g + 0.0722 * b, count: n };
}

type Blob = { count: number; cx: number; cy: number; seedX: number; seedY: number };

function chroma(r: number, g: number, b: number): number {
  return Math.max(r, g, b) - Math.min(r, g, b);
}

function connectedBlobs(
  flags: Uint8Array,
  gray: Uint8Array,
  width: number,
  height: number,
): Blob[] {
  const seen = new Uint8Array(width * height);
  const blobs: Blob[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const start = y * width + x;
      if (!flags[start] || seen[start]) {
        continue;
      }
      const stack = [x, y];
      seen[start] = 1;
      let count = 0;
      let sx = 0;
      let sy = 0;
      let seedX = x;
      let seedY = y;
      let seedL = gray[start]!;
      while (stack.length > 0) {
        const cy = stack.pop()!;
        const cx = stack.pop()!;
        const idx = cy * width + cx;
        count += 1;
        sx += cx;
        sy += cy;
        const l = gray[idx]!;
        if (l < seedL) {
          seedL = l;
          seedX = cx;
          seedY = cy;
        }
        const nbs = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        for (const [dx, dy] of nbs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
            continue;
          }
          const ni = ny * width + nx;
          if (!flags[ni] || seen[ni]) {
            continue;
          }
          seen[ni] = 1;
          stack.push(nx, ny);
        }
      }
      blobs.push({
        count,
        cx: sx / count,
        cy: sy / count,
        seedX,
        seedY,
      });
    }
  }
  return blobs;
}

function isToolSeed(
  r: number,
  g: number,
  b: number,
  luma: number,
  paper: { r: number; g: number; b: number; luma: number },
): boolean {
  const dPaper = Math.hypot(r - paper.r, g - paper.g, b - paper.b);
  const c = chroma(r, g, b);
  const paperC = chroma(paper.r, paper.g, paper.b);
  const colorful = c > paperC + 22 && dPaper > 48 && luma < paper.luma - 40;
  const dark = luma < paper.luma - 105 && dPaper > 80;
  return colorful || dark;
}

/**
 * Find objects on a calibrated page by seeding on tool-like pixels,
 * then tracing each seed with the same color grow as a click.
 */
export function detectToolsOnPaper(
  image: RasterImage,
  paperCorners: Vec2[],
): DetectedTool[] {
  if (paperCorners.length !== 4) {
    return [];
  }
  const scaled = downscale(image, 512);
  const src = scaled.image;
  const quad = insetQuad(
    paperCorners.map((p) => ({
      x: p.x / scaled.scaleX,
      y: p.y / scaled.scaleY,
    })),
    0.05,
  );
  const inside = (x: number, y: number) =>
    pointInPolygon({ x: x + 0.5, y: y + 0.5 }, quad);
  const paper = samplePaper(src, inside);
  if (paper.count < 20) {
    return [];
  }
  const gray = new Uint8Array(src.width * src.height);
  const flags = new Uint8Array(src.width * src.height);
  let paperPixels = 0;
  for (let y = 0; y < src.height; y += 1) {
    for (let x = 0; x < src.width; x += 1) {
      const idx = y * src.width + x;
      const i = idx * 4;
      gray[idx] = luminance(src.data, i);
      if (!inside(x, y)) {
        continue;
      }
      paperPixels += 1;
      if (isToolSeed(src.data[i]!, src.data[i + 1]!, src.data[i + 2]!, gray[idx]!, paper)) {
        flags[idx] = 1;
      }
    }
  }
  const minArea = Math.max(40, paperPixels * 0.002);
  const blobs = connectedBlobs(flags, gray, src.width, src.height)
    .filter((b) => b.count >= minArea && b.count <= paperPixels * 0.35)
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const found: DetectedTool[] = [];
  for (const blob of blobs) {
    const seed = { x: blob.seedX, y: blob.seedY };
    if (found.some((t) => pointInPolygon(seed, t.polygon.points))) {
      continue;
    }
    const traced = floodFillTrace(src, [{ x: seed.x, y: seed.y, label: 1 }]);
    const polygon = traced.polygons[0];
    if (!polygon || polygon.points.length < 3) {
      continue;
    }
    const centroid = polygon.points.reduce(
      (s, p) => ({ x: s.x + p.x / polygon.points.length, y: s.y + p.y / polygon.points.length }),
      { x: 0, y: 0 },
    );
    if (!pointInPolygon(centroid, quad)) {
      continue;
    }
    if (found.some((t) => pointInPolygon(centroid, t.polygon.points))) {
      continue;
    }
    found.push({
      polygon: {
        ...polygon,
        points: polygon.points.map((p) => ({
          x: p.x * scaled.scaleX,
          y: p.y * scaled.scaleY,
        })),
      },
      confidence: traced.confidence,
    });
  }
  return found;
}

