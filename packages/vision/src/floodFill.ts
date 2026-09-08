import type { TracePromptPoint } from "./types.js";
import { maskToPolygons } from "./maskToPolygons.js";
import type { TraceSuggestion } from "./types.js";

export type RasterImage = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

function luminance(data: Uint8ClampedArray, i: number): number {
  return 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
}

function colorDist(
  data: Uint8ClampedArray,
  i: number,
  r: number,
  g: number,
  b: number,
): number {
  return Math.hypot(data[i]! - r, data[i + 1]! - g, data[i + 2]! - b);
}

function downscaleRgba(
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

function grayImage(image: RasterImage): Uint8Array {
  const gray = new Uint8Array(image.width * image.height);
  for (let i = 0; i < gray.length; i += 1) {
    gray[i] = luminance(image.data, i * 4);
  }
  return gray;
}

function sampledPercentile(gray: Uint8Array, p: number): number {
  const step = Math.max(1, Math.floor(gray.length / 4000));
  const samples: number[] = [];
  for (let i = 0; i < gray.length; i += step) {
    samples.push(gray[i]!);
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor((samples.length - 1) * p)]!;
}

function darkestNearby(
  gray: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  radius: number,
): { x: number; y: number } {
  let bestX = x;
  let bestY = y;
  let bestL = gray[y * width + x]!;
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
        continue;
      }
      const l = gray[ny * width + nx]!;
      if (l < bestL) {
        bestL = l;
        bestX = nx;
        bestY = ny;
      }
    }
  }
  return { x: bestX, y: bestY };
}

function samplePaperRgb(
  image: RasterImage,
  gray: Uint8Array,
): { r: number; g: number; b: number; luma: number } {
  const floor = sampledPercentile(gray, 0.78);
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < gray.length; i += Math.max(1, Math.floor(gray.length / 3500))) {
    if (gray[i]! < floor) {
      continue;
    }
    const o = i * 4;
    r += image.data[o]!;
    g += image.data[o + 1]!;
    b += image.data[o + 2]!;
    n += 1;
  }
  if (n === 0) {
    return { r: 240, g: 240, b: 240, luma: 240 };
  }
  r /= n;
  g /= n;
  b /= n;
  return { r, g, b, luma: 0.2126 * r + 0.7152 * g + 0.0722 * b };
}

function sampleSeedRgb(
  image: RasterImage,
  gray: Uint8Array,
  x: number,
  y: number,
  radius: number,
  paperL: number,
): { r: number; g: number; b: number; luma: number; x: number; y: number } {
  const dark = darkestNearby(gray, image.width, image.height, x, y, radius);
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const nx = dark.x + dx;
      const ny = dark.y + dy;
      if (nx < 0 || ny < 0 || nx >= image.width || ny >= image.height) {
        continue;
      }
      const idx = ny * image.width + nx;
      if (gray[idx]! > paperL - 18) {
        continue;
      }
      const o = idx * 4;
      rs.push(image.data[o]!);
      gs.push(image.data[o + 1]!);
      bs.push(image.data[o + 2]!);
    }
  }
  const mid = (arr: number[]) => {
    if (arr.length === 0) {
      const o = (dark.y * image.width + dark.x) * 4;
      return image.data[o]!;
    }
    arr.sort((a, b) => a - b);
    return arr[Math.floor(arr.length / 2)]!;
  };
  const r = mid(rs);
  const g = mid(gs);
  const b = mid(bs);
  return {
    r,
    g,
    b,
    luma: 0.2126 * r + 0.7152 * g + 0.0722 * b,
    x: dark.x,
    y: dark.y,
  };
}

function signedArea(points: { x: number; y: number }[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

function growMask(
  accept: (idx: number) => boolean,
  width: number,
  height: number,
  sx: number,
  sy: number,
): { mask: Uint8Array; count: number } {
  const mask = new Uint8Array(width * height);
  const stack = [sx, sy];
  let count = 0;
  while (stack.length > 0) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    if (x < 0 || y < 0 || x >= width || y >= height) {
      continue;
    }
    const idx = y * width + x;
    if (mask[idx] || !accept(idx)) {
      continue;
    }
    mask[idx] = 1;
    count += 1;
    stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
  }
  return { mask, count };
}

function fillHoles(mask: Uint8Array, width: number, height: number): void {
  const outside = new Uint8Array(width * height);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) {
      return;
    }
    const i = y * width + x;
    if (mask[i] || outside[i]) {
      return;
    }
    outside[i] = 1;
    stack.push(x, y);
  };
  for (let x = 0; x < width; x += 1) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    push(0, y);
    push(width - 1, y);
  }
  while (stack.length > 0) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    push(x + 1, y);
    push(x - 1, y);
    push(x, y + 1);
    push(x, y - 1);
  }
  for (let i = 0; i < mask.length; i += 1) {
    if (!mask[i] && !outside[i]) {
      mask[i] = 1;
    }
  }
}

function colorGrow(
  image: RasterImage,
  sx: number,
  sy: number,
  seedTol: number,
  neighborTol: number,
): { mask: Uint8Array; count: number } {
  const si = (sy * image.width + sx) * 4;
  const sr = image.data[si]!;
  const sg = image.data[si + 1]!;
  const sb = image.data[si + 2]!;
  const mask = new Uint8Array(image.width * image.height);
  const stack = [sx, sy];
  let count = 0;
  while (stack.length > 0) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) {
      continue;
    }
    const idx = y * image.width + x;
    if (mask[idx]) {
      continue;
    }
    const i = idx * 4;
    const toSeed = colorDist(image.data, i, sr, sg, sb);
    let nearNeighbor = false;
    if (toSeed > seedTol) {
      const nbs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [dx, dy] of nbs) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= image.width || ny >= image.height) {
          continue;
        }
        const ni = ny * image.width + nx;
        if (!mask[ni]) {
          continue;
        }
        const n = ni * 4;
        if (
          colorDist(image.data, i, image.data[n]!, image.data[n + 1]!, image.data[n + 2]!) <=
          neighborTol
        ) {
          nearNeighbor = true;
          break;
        }
      }
      if (!nearNeighbor) {
        continue;
      }
    }
    mask[idx] = 1;
    count += 1;
    stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
  }
  return { mask, count };
}

/**
 * Click-to-region fallback used when SAM weights are unavailable.
 * Grows by color (so paper shadows don't join the tool) and simplifies
 * to a coarse outline that can be edited by hand.
 */
export function floodFillTrace(
  image: RasterImage,
  prompts: TracePromptPoint[],
  tolerance = 36,
): TraceSuggestion {
  const seed = prompts.find((p) => p.label === 1) ?? prompts[0];
  if (!seed) {
    return { polygons: [], confidence: 0 };
  }
  const scaled = downscaleRgba(image, 512);
  const src = scaled.image;
  const sx0 = Math.max(0, Math.min(src.width - 1, Math.round(seed.x / scaled.scaleX)));
  const sy0 = Math.max(0, Math.min(src.height - 1, Math.round(seed.y / scaled.scaleY)));
  const gray = grayImage(src);
  const paper = samplePaperRgb(src, gray);
  const tool = sampleSeedRgb(src, gray, sx0, sy0, 10, paper.luma);
  const maxLuma = tool.luma + (paper.luma - tool.luma) * 0.36;

  const acceptTool = (idx: number) => {
    const o = idx * 4;
    const r = src.data[o]!;
    const g = src.data[o + 1]!;
    const b = src.data[o + 2]!;
    const luma = gray[idx]!;
    if (luma > maxLuma) {
      return false;
    }
    const dSeed = Math.hypot(r - tool.r, g - tool.g, b - tool.b);
    const dPaper = Math.hypot(r - paper.r, g - paper.g, b - paper.b);
    return dSeed <= Math.max(22, dPaper * 0.55);
  };

  let mask: Uint8Array | null = null;
  let count = 0;
  if (tool.luma < paper.luma - 14) {
    const grown = growMask(acceptTool, src.width, src.height, tool.x, tool.y);
    if (grown.count >= 16 && grown.count < src.width * src.height * 0.42) {
      mask = grown.mask;
      count = grown.count;
    }
  }
  if (!mask) {
    const grown = colorGrow(src, sx0, sy0, Math.max(tolerance, 40), 16);
    if (grown.count >= 16 && grown.count < src.width * src.height * 0.28) {
      mask = grown.mask;
      count = grown.count;
    }
  }
  if (!mask) {
    return { polygons: [], confidence: 0 };
  }
  fillHoles(mask, src.width, src.height);

  const polygons = maskToPolygons(mask, src.width, src.height, {
    simplifyEpsilon: Math.max(1.5, Math.sqrt(Math.max(count, 16)) * 0.05),
    minPoints: 18,
    maxPoints: 48,
    minVertexSpacing: 2,
  })
    .sort((a, b) => signedArea(b.points) - signedArea(a.points))
    .slice(0, 1)
    .map((poly) => ({
      ...poly,
      points: poly.points.map((p) => ({
        x: p.x * scaled.scaleX,
        y: p.y * scaled.scaleY,
      })),
    }));
  return {
    polygons,
    confidence: polygons.length > 0 ? 0.55 : 0,
  };
}

