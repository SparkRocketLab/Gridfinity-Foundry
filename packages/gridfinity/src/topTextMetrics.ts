import opentype from "opentype.js";
import type { Font, Path } from "opentype.js";
import type { Polygon, Vec2 } from "@gridfinity-studio/document";
import { pointInPolygon, signedArea } from "@gridfinity-studio/document";
import {
  TOP_TEXT_CONTENT_DEFAULT,
  TOP_TEXT_SIZE_DEFAULT_MM,
  clampTopTextSizeMm,
  sanitizeTopTextContent,
} from "./shapes.js";

export type TopTextMetricsBox = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
};

/** One filled glyph region: outer contour plus counter holes (e.g. the eye of "e"). */
export type TopTextGlyphContour = {
  outer: Vec2[];
  holes: Vec2[][];
};

let cachedFont: Font | null = null;
let fontLoad: Promise<Font> | null = null;

function emptyBox(sizeMm: number): TopTextMetricsBox {
  const half = Math.max(2, sizeMm * 0.35);
  return {
    minX: -half,
    minY: -half * 0.4,
    maxX: half,
    maxY: half * 0.4,
    width: half * 2,
    height: half * 0.8,
  };
}

/** Approximate advance when the emboss font is not loaded yet. */
function approximateBox(
  content: string,
  sizeMm: number,
): TopTextMetricsBox {
  const size = clampTopTextSizeMm(sizeMm);
  const text = sanitizeTopTextContent(content);
  if (text.length === 0) {
    return emptyBox(size);
  }
  // Overpass-ish average advance (~0.48 em); height ≈ 0.72 em.
  const width = Math.max(size * 0.35, text.length * size * 0.48);
  const height = size * 0.72;
  const halfW = width / 2;
  const halfH = height / 2;
  return {
    minX: -halfW,
    minY: -halfH,
    maxX: halfW,
    maxY: halfH,
    width,
    height,
  };
}

function boxFromPath(path: Path, sizeMm: number): TopTextMetricsBox {
  const bb = path.getBoundingBox();
  if (
    !Number.isFinite(bb.x1) ||
    !Number.isFinite(bb.x2) ||
    !Number.isFinite(bb.y1) ||
    !Number.isFinite(bb.y2) ||
    bb.x2 - bb.x1 < 1e-6 ||
    bb.y2 - bb.y1 < 1e-6
  ) {
    return emptyBox(sizeMm);
  }
  // opentype Y grows up; flip so +Y matches our layout space.
  const minX = bb.x1;
  const maxX = bb.x2;
  const minY = -bb.y2;
  const maxY = -bb.y1;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return {
    minX: minX - cx,
    minY: minY - cy,
    maxX: maxX - cx,
    maxY: maxY - cy,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function isTopTextFontReady(): boolean {
  return cachedFont != null;
}

export function getTopTextFont(): Font | null {
  return cachedFont;
}

export async function ensureTopTextMetricsFont(
  bytes: ArrayBuffer,
): Promise<Font> {
  if (cachedFont) {
    return cachedFont;
  }
  if (!fontLoad) {
    fontLoad = Promise.resolve(opentype.parse(bytes)).then((font) => {
      cachedFont = font;
      return font;
    });
  }
  return fontLoad;
}

export function setTopTextMetricsFont(font: Font): void {
  cachedFont = font;
}

export function measureTopTextBox(
  content: string,
  sizeMm: number = TOP_TEXT_SIZE_DEFAULT_MM,
): TopTextMetricsBox {
  const size = clampTopTextSizeMm(sizeMm);
  const text = sanitizeTopTextContent(content);
  if (text.length === 0) {
    return emptyBox(size);
  }
  if (!cachedFont) {
    return approximateBox(text, size);
  }
  const path = cachedFont.getPath(text, 0, 0, size);
  return boxFromPath(path, size);
}

export function topTextBoundsPoints(
  content: string,
  sizeMm: number = TOP_TEXT_SIZE_DEFAULT_MM,
): Vec2[] {
  const box = measureTopTextBox(content, sizeMm);
  return [
    { x: box.maxX, y: box.minY },
    { x: box.maxX, y: box.maxY },
    { x: box.minX, y: box.maxY },
    { x: box.minX, y: box.minY },
  ];
}

export function topTextBoundsPolygon(
  id: string,
  content: string,
  sizeMm?: number,
): Polygon {
  return { id, points: topTextBoundsPoints(content, sizeMm) };
}

function ringAreaAbs(ring: Vec2[]): number {
  return Math.abs(signedArea(ring));
}

function ringCentroid(ring: Vec2[]): Vec2 {
  let x = 0;
  let y = 0;
  for (const p of ring) {
    x += p.x;
    y += p.y;
  }
  const n = Math.max(1, ring.length);
  return { x: x / n, y: y / n };
}

function ensureWinding(ring: Vec2[], positive: boolean): Vec2[] {
  const area = signedArea(ring);
  if ((area > 0) === positive) {
    return ring;
  }
  return [...ring].reverse();
}

/** Nest raw rings into outer contours with holes via containment. */
export function nestGlyphRings(rings: Vec2[][]): TopTextGlyphContour[] {
  if (rings.length === 0) {
    return [];
  }
  const indexed = rings
    .map((ring, index) => ({ ring, index, area: ringAreaAbs(ring) }))
    .filter((r) => r.ring.length >= 3 && r.area > 1e-8)
    .sort((a, b) => b.area - a.area);

  const parentOf = new Map<number, number>();
  for (let i = 0; i < indexed.length; i += 1) {
    const child = indexed[i]!;
    const c = ringCentroid(child.ring);
    let parent: number | null = null;
    let parentArea = Infinity;
    for (let j = 0; j < i; j += 1) {
      const cand = indexed[j]!;
      if (cand.area <= child.area + 1e-9) {
        continue;
      }
      if (pointInPolygon(c, cand.ring) && cand.area < parentArea) {
        parent = cand.index;
        parentArea = cand.area;
      }
    }
    if (parent != null) {
      parentOf.set(child.index, parent);
    }
  }

  const contours: TopTextGlyphContour[] = [];
  for (const item of indexed) {
    if (parentOf.has(item.index)) {
      continue;
    }
    const holes: Vec2[][] = [];
    for (const other of indexed) {
      if (parentOf.get(other.index) === item.index) {
        // Hole winding opposite of outer for earcut.
        holes.push(ensureWinding(other.ring, false));
      }
    }
    contours.push({
      outer: ensureWinding(item.ring, true),
      holes,
    });
  }
  return contours;
}

function extractRawRings(
  path: Path,
  cx: number,
  cy: number,
  curveSegments: number,
): Vec2[][] {
  const rings: Vec2[][] = [];
  let current: Vec2[] = [];
  let px = 0;
  let py = 0;

  const push = (x: number, y: number) => {
    current.push({ x: x - cx, y: -(y - cy) });
  };

  for (const cmd of path.commands) {
    if (cmd.type === "M") {
      if (current.length >= 3) {
        rings.push(current);
      }
      current = [];
      px = cmd.x;
      py = cmd.y;
      push(cmd.x, cmd.y);
    } else if (cmd.type === "L") {
      px = cmd.x;
      py = cmd.y;
      push(cmd.x, cmd.y);
    } else if (cmd.type === "Q") {
      const x0 = px;
      const y0 = py;
      for (let i = 1; i <= curveSegments; i += 1) {
        const t = i / curveSegments;
        const u = 1 - t;
        const x = u * u * x0 + 2 * u * t * cmd.x1 + t * t * cmd.x;
        const y = u * u * y0 + 2 * u * t * cmd.y1 + t * t * cmd.y;
        push(x, y);
      }
      px = cmd.x;
      py = cmd.y;
    } else if (cmd.type === "C") {
      const x0 = px;
      const y0 = py;
      for (let i = 1; i <= curveSegments; i += 1) {
        const t = i / curveSegments;
        const u = 1 - t;
        const x =
          u * u * u * x0 +
          3 * u * u * t * cmd.x1 +
          3 * u * t * t * cmd.x2 +
          t * t * t * cmd.x;
        const y =
          u * u * u * y0 +
          3 * u * u * t * cmd.y1 +
          3 * u * t * t * cmd.y2 +
          t * t * t * cmd.y;
        push(x, y);
      }
      px = cmd.x;
      py = cmd.y;
    } else if (cmd.type === "Z") {
      if (current.length >= 3) {
        rings.push(current);
      }
      current = [];
    }
  }
  if (current.length >= 3) {
    rings.push(current);
  }
  return rings;
}

/** Glyph contours with counters nested as holes; origin = glyph bbox center. */
export function topTextGlyphContours(
  content: string,
  sizeMm: number = TOP_TEXT_SIZE_DEFAULT_MM,
  curveSegments = 10,
): TopTextGlyphContour[] {
  const size = clampTopTextSizeMm(sizeMm);
  const text = sanitizeTopTextContent(content);
  if (text.length === 0) {
    return [{ outer: topTextBoundsPoints(TOP_TEXT_CONTENT_DEFAULT, size), holes: [] }];
  }
  if (!cachedFont) {
    return [{ outer: topTextBoundsPoints(text, size), holes: [] }];
  }
  const path = cachedFont.getPath(text, 0, 0, size);
  const bb = path.getBoundingBox();
  const cx = (bb.x1 + bb.x2) / 2;
  const cy = (bb.y1 + bb.y2) / 2;
  const rings = extractRawRings(path, cx, cy, curveSegments);
  const nested = nestGlyphRings(rings);
  return nested.length > 0
    ? nested
    : [{ outer: topTextBoundsPoints(text, size), holes: [] }];
}

/** Flattened rings (outers then holes); prefer {@link topTextGlyphContours}. */
export function topTextGlyphRings(
  content: string,
  sizeMm: number = TOP_TEXT_SIZE_DEFAULT_MM,
  curveSegments = 10,
): Vec2[][] {
  const contours = topTextGlyphContours(content, sizeMm, curveSegments);
  const rings: Vec2[][] = [];
  for (const contour of contours) {
    rings.push(contour.outer);
    for (const hole of contour.holes) {
      rings.push(hole);
    }
  }
  return rings;
}
