import type { Vec2 } from "@gridfinity-studio/document";
import {
  getTopTextFont,
  topTextGlyphContours,
} from "@gridfinity-studio/gridfinity";
import {
  MeshBuilder,
  rectRingWithCornerRadii,
  type BuiltMesh,
} from "../baseplate/meshBuilder.js";
import { addPolygonFace, addVerticalWalls } from "../insert/faces.js";
import { ensureTopTextFont } from "../insert/topTextFont.js";

export const LABEL_PLATE_EMBOSS_MM = 0.45;

export type LabelPlateQrMatrix = {
  size: number;
  data: boolean[][];
};

export type LabelPlateContent = {
  title: string;
  subtitle?: string;
  note?: string;
  qr?: LabelPlateQrMatrix | null;
  alongMm: number;
  depthMm: number;
  thicknessMm: number;
  cornerRadiusMm: number;
};

type Ring = Array<{ x: number; y: number }>;

function fitTitleSize(text: string, maxWidthMm: number, maxSizeMm: number): number {
  let size = maxSizeMm;
  const min = 1.4;
  while (size > min) {
    const width = text.length * size * 0.56;
    if (width <= maxWidthMm) {
      return size;
    }
    size -= 0.15;
  }
  return min;
}

function shiftRing(ring: Vec2[], dx: number, dy: number): Ring {
  return ring.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

function contourBounds(
  contours: Array<{ outer: Vec2[]; holes: Vec2[][] }>,
): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const contour of contours) {
    for (const p of contour.outer) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  return { minX, minY, maxX, maxY };
}

function engraveContours(
  mb: MeshBuilder,
  contours: Array<{ outer: Vec2[]; holes: Vec2[][] }>,
  origin: { x: number; y: number },
  zFloor: number,
  zTop: number,
  topHoles: Ring[],
): void {
  const bounds = contourBounds(contours);
  const dx = origin.x - bounds.minX;
  const dy = origin.y - bounds.minY;
  for (const contour of contours) {
    if (contour.outer.length < 3) {
      continue;
    }
    const outer = shiftRing(contour.outer, dx, dy);
    const holes = contour.holes
      .filter((h) => h.length >= 3)
      .map((h) => shiftRing(h, dx, dy));
    addVerticalWalls(mb, outer, zFloor, zTop, true);
    for (const hole of holes) {
      addVerticalWalls(mb, hole, zFloor, zTop, false);
    }
    addPolygonFace(mb, outer, zFloor, holes, false);
    for (const hole of holes) {
      addPolygonFace(mb, hole, zTop, [], true);
    }
    topHoles.push(outer);
  }
}

function engraveQr(
  mb: MeshBuilder,
  matrix: LabelPlateQrMatrix,
  origin: { x: number; y: number },
  sizeMm: number,
  zFloor: number,
  zTop: number,
  topHoles: Ring[],
): void {
  const cell = sizeMm / matrix.size;
  for (let y = 0; y < matrix.size; y += 1) {
    for (let x = 0; x < matrix.size; x += 1) {
      if (!matrix.data[y]?.[x]) {
        continue;
      }
      const x0 = origin.x + x * cell;
      const y0 = origin.y + (matrix.size - 1 - y) * cell;
      const ring: Ring = [
        { x: x0, y: y0 },
        { x: x0 + cell, y: y0 },
        { x: x0 + cell, y: y0 + cell },
        { x: x0, y: y0 + cell },
      ];
      addVerticalWalls(mb, ring, zFloor, zTop, true);
      addPolygonFace(mb, ring, zFloor, [], false);
      topHoles.push(ring);
    }
  }
}

/**
 * Build a drop-in printed label plate mesh (blank + engraved text/QR).
 * Coordinates: X = along wall, Y = into cavity, Z = thickness.
 * Call {@link ensureLabelPlateFont} first so glyph contours are available.
 */
export function buildLabelPlateMesh(content: LabelPlateContent): BuiltMesh {
  const along = Math.max(4, content.alongMm);
  const depth = Math.max(3, content.depthMm);
  const thickness = Math.max(0.6, content.thicknessMm);
  const radius = Math.max(0, Math.min(content.cornerRadiusMm, along / 2, depth / 2));
  const emboss = Math.min(LABEL_PLATE_EMBOSS_MM, thickness * 0.45);
  const zTop = thickness;
  const zFloor = thickness - emboss;

  const mb = new MeshBuilder();
  const outline = rectRingWithCornerRadii(
    along / 2,
    depth / 2,
    along,
    depth,
    { sw: radius, se: radius, ne: radius, nw: radius },
    0,
    6,
  ).map((p) => ({ x: p.x, y: p.y }));

  const pad = Math.min(0.7, depth * 0.12);
  const qr = content.qr ?? null;
  const qrSize = qr ? Math.min(depth - pad * 2, 7.2) : 0;
  const textRight = qr ? along - pad - qrSize - pad * 0.5 : along - pad;
  const textWidth = Math.max(4, textRight - pad);

  const titleSize = fitTitleSize(
    content.title,
    textWidth,
    Math.min(3.2, depth * 0.42),
  );
  const detailSize = Math.min(1.7, titleSize * 0.55);
  const lines: Array<{ text: string; size: number }> = [
    { text: content.title, size: titleSize },
  ];
  if (content.subtitle?.trim()) {
    lines.push({ text: content.subtitle.trim(), size: detailSize });
  }
  if (content.note?.trim()) {
    lines.push({ text: content.note.trim(), size: detailSize });
  }

  const lineGap = 0.35;
  const blockHeight =
    lines.reduce((sum, line) => sum + line.size, 0) +
    Math.max(0, lines.length - 1) * lineGap;
  const topHoles: Ring[] = [];

  let cursorY = (depth - blockHeight) / 2;
  for (const line of lines) {
    if (line.text.trim() && getTopTextFont()) {
      engraveContours(
        mb,
        topTextGlyphContours(line.text, line.size),
        { x: pad, y: cursorY },
        zFloor,
        zTop,
        topHoles,
      );
    } else if (line.text.trim()) {
      // Font missing: rectangular placeholder pocket for the line.
      const w = Math.min(textWidth, line.text.length * line.size * 0.56);
      const h = line.size * 0.85;
      const ring: Ring = [
        { x: pad, y: cursorY },
        { x: pad + w, y: cursorY },
        { x: pad + w, y: cursorY + h },
        { x: pad, y: cursorY + h },
      ];
      addVerticalWalls(mb, ring, zFloor, zTop, true);
      addPolygonFace(mb, ring, zFloor, [], false);
      topHoles.push(ring);
    }
    cursorY += line.size + lineGap;
  }

  if (qr && qrSize > 2) {
    engraveQr(
      mb,
      qr,
      { x: along - pad - qrSize, y: (depth - qrSize) / 2 },
      qrSize,
      zFloor,
      zTop,
      topHoles,
    );
  }

  addPolygonFace(mb, outline, 0, [], false);
  addVerticalWalls(mb, outline, 0, zTop, false);
  addPolygonFace(mb, outline, zTop, topHoles, true);

  return mb.build();
}

/** Load Overpass so {@link buildLabelPlateMesh} can engrave real glyphs. */
export async function ensureLabelPlateFont(): Promise<void> {
  await ensureTopTextFont();
}
