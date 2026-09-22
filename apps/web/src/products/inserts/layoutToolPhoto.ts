import {
  applyTransform2D,
  pointInPolygon,
  polygonBounds,
  type Polygon,
  type Tool,
  type Transform2D,
  type Vec2,
} from "@gridfinity-studio/document";
import { isBuiltinShape } from "@gridfinity-studio/gridfinity";
import {
  applyHomography,
  invertHomography,
  type ImageBuffer,
} from "@gridfinity-studio/vision";

export type ToolCutout = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  /** World-mm position of bitmap pixel (0, 0) — top-left, Y-down. */
  originX: number;
  originY: number;
  mmPerPx: number;
};

export type Affine2 = {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
};

const MAX_EDGE_PX = 512;
const PAD_PX = 1;

export function shouldOverlayToolPhoto(tool: Tool): boolean {
  return Boolean(tool.sourceAssetId) && !isBuiltinShape(tool);
}

export function toolPhotoSignature(tool: Tool): string {
  return JSON.stringify({
    id: tool.id,
    sourceAssetId: tool.sourceAssetId,
    outlines: tool.outlines,
  });
}

function worldToImage(point: Vec2, imageToWorld?: number[]): Vec2 {
  if (!imageToWorld || imageToWorld.length < 9) {
    return point;
  }
  try {
    return applyHomography(invertHomography(imageToWorld), point);
  } catch {
    return point;
  }
}

function pointInOutlines(point: Vec2, outlines: Polygon[]): boolean {
  for (const outline of outlines) {
    if (outline.points.length < 3 || !pointInPolygon(point, outline.points)) {
      continue;
    }
    const inHole = Boolean(
      outline.holes?.some(
        (hole) => hole.length >= 3 && pointInPolygon(point, hole),
      ),
    );
    if (!inHole) {
      return true;
    }
  }
  return false;
}

function sampleNearest(
  source: ImageBuffer,
  x: number,
  y: number,
): [number, number, number, number] {
  if (x < 0 || y < 0 || x >= source.width || y >= source.height) {
    return [0, 0, 0, 0];
  }
  const i = (y * source.width + x) * 4;
  return [
    source.data[i]!,
    source.data[i + 1]!,
    source.data[i + 2]!,
    source.data[i + 3]!,
  ];
}

function sampleBilinear(
  source: ImageBuffer,
  x: number,
  y: number,
): [number, number, number, number] {
  if (x < 0 || y < 0 || x >= source.width || y >= source.height) {
    return [0, 0, 0, 0];
  }
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = x0 + 1;
  const y1 = y0 + 1;
  if (x1 >= source.width || y1 >= source.height) {
    return sampleNearest(source, x0, y0);
  }
  const fx = x - x0;
  const fy = y - y0;
  const c00 = sampleNearest(source, x0, y0);
  const c10 = sampleNearest(source, x1, y0);
  const c01 = sampleNearest(source, x0, y1);
  const c11 = sampleNearest(source, x1, y1);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const r0 = mix(c00[0], c10[0], fx);
  const g0 = mix(c00[1], c10[1], fx);
  const b0 = mix(c00[2], c10[2], fx);
  const a0 = mix(c00[3], c10[3], fx);
  const r1 = mix(c01[0], c11[0], fx);
  const g1 = mix(c01[1], c11[1], fx);
  const b1 = mix(c01[2], c11[2], fx);
  const a1 = mix(c01[3], c11[3], fx);
  return [
    mix(r0, r1, fy),
    mix(g0, g1, fy),
    mix(b0, b1, fy),
    mix(a0, a1, fy),
  ];
}

function outlineBounds(outlines: Polygon[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  const points: Vec2[] = [];
  for (const outline of outlines) {
    points.push(...outline.points);
    for (const hole of outline.holes ?? []) {
      points.push(...hole);
    }
  }
  return polygonBounds(points);
}

export function warpToolCutout(options: {
  source: ImageBuffer;
  imageToWorld?: number[];
  outlines: Polygon[];
  pxPerMm?: number;
  maxEdgePx?: number;
}): ToolCutout | null {
  const { source, imageToWorld, outlines } = options;
  if (outlines.every((outline) => outline.points.length < 3)) {
    return null;
  }
  const bounds = outlineBounds(outlines);
  const worldW = bounds.maxX - bounds.minX;
  const worldH = bounds.maxY - bounds.minY;
  if (worldW < 1e-6 || worldH < 1e-6) {
    return null;
  }
  const imageCorners = [
    { x: bounds.minX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.maxY },
  ].map((p) => worldToImage(p, imageToWorld));
  const imageBox = polygonBounds(imageCorners);
  const imageW = Math.max(1, imageBox.maxX - imageBox.minX);
  let pxPerMm = options.pxPerMm ?? imageW / worldW;
  if (!Number.isFinite(pxPerMm) || pxPerMm <= 0) {
    pxPerMm = 2;
  }
  const maxEdge = options.maxEdgePx ?? MAX_EDGE_PX;
  const unpaddedW = Math.max(1, Math.round(worldW * pxPerMm));
  const unpaddedH = Math.max(1, Math.round(worldH * pxPerMm));
  const scale = Math.min(1, maxEdge / Math.max(unpaddedW, unpaddedH));
  pxPerMm *= scale;
  const mmPerPx = 1 / pxPerMm;
  const width = Math.max(1, Math.round(worldW * pxPerMm) + PAD_PX * 2);
  const height = Math.max(1, Math.round(worldH * pxPerMm) + PAD_PX * 2);
  const originX = bounds.minX - PAD_PX * mmPerPx;
  const originY = bounds.maxY + PAD_PX * mmPerPx;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const world = {
        x: originX + (x + 0.5) * mmPerPx,
        y: originY - (y + 0.5) * mmPerPx,
      };
      const dest = (y * width + x) * 4;
      if (!pointInOutlines(world, outlines)) {
        continue;
      }
      const src = worldToImage(world, imageToWorld);
      const [r, g, b, a] = sampleBilinear(source, src.x, src.y);
      data[dest] = r;
      data[dest + 1] = g;
      data[dest + 2] = b;
      data[dest + 3] = a;
    }
  }
  return { width, height, data, originX, originY, mmPerPx };
}

export function cutoutDrawTransform(
  cutout: Pick<ToolCutout, "originX" | "originY" | "mmPerPx">,
  transform: Transform2D,
  toCanvas: (point: Vec2) => Vec2,
): Affine2 {
  const world00 = applyTransform2D(
    { x: cutout.originX, y: cutout.originY },
    transform,
  );
  const world10 = applyTransform2D(
    { x: cutout.originX + cutout.mmPerPx, y: cutout.originY },
    transform,
  );
  const world01 = applyTransform2D(
    { x: cutout.originX, y: cutout.originY - cutout.mmPerPx },
    transform,
  );
  const c00 = toCanvas(world00);
  const c10 = toCanvas(world10);
  const c01 = toCanvas(world01);
  return {
    a: c10.x - c00.x,
    b: c10.y - c00.y,
    c: c01.x - c00.x,
    d: c01.y - c00.y,
    e: c00.x,
    f: c00.y,
  };
}

export function readImageBuffer(
  source: CanvasImageSource,
  width: number,
  height: number,
): ImageBuffer | null {
  if (typeof document === "undefined" || width < 1 || height < 1) {
    return null;
  }
  try {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      return null;
    }
    ctx.drawImage(source, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    return {
      width: imageData.width,
      height: imageData.height,
      data: imageData.data,
    };
  } catch {
    return null;
  }
}

export function cutoutBitmapCanvas(cutout: ToolCutout): HTMLCanvasElement | null {
  if (typeof document === "undefined") {
    return null;
  }
  try {
    const canvas = document.createElement("canvas");
    canvas.width = cutout.width;
    canvas.height = cutout.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return null;
    }
    const imageData = ctx.createImageData(cutout.width, cutout.height);
    imageData.data.set(cutout.data);
    ctx.putImageData(imageData, 0, 0);
    return canvas;
  } catch {
    return null;
  }
}
