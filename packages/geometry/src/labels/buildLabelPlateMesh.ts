import type { Vec2 } from "@gridfinity-studio/document";
import {
  TOP_TEXT_EXTRUDE_MM,
  TOP_TEXT_SIZE_MIN_MM,
  clampTopTextSizeMm,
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

/**
 * Raised letter height — same 1 mm emboss as cutout top text
 * ({@link TOP_TEXT_EXTRUDE_MM}).
 */
export const LABEL_PLATE_EMBOSS_MM = TOP_TEXT_EXTRUDE_MM;

/**
 * Smallest letter height allowed on plates. Matches cutout top-text minimum
 * ({@link TOP_TEXT_SIZE_MIN_MM}) for clean 0.4 mm-nozzle printing.
 */
export const LABEL_PLATE_TEXT_MIN_MM = TOP_TEXT_SIZE_MIN_MM;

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

/** One laid-out line in SVG coords (y = 0 at top edge, increases downward). */
export type LabelPlateTextLine = {
  text: string;
  sizeMm: number;
  x: number;
  /** Top of the glyph bounding box in SVG Y-down space. */
  y: number;
  width: number;
  height: number;
};

export type LabelPlateTextLayout = {
  pad: number;
  textWidth: number;
  lines: LabelPlateTextLine[];
  /** Extra lines skipped because they would need sub-minimum letter height. */
  omitted: string[];
};

type Ring = Array<{ x: number; y: number }>;
type Contour = { outer: Vec2[]; holes: Vec2[][] };
type Bounds = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
};

function shiftRing(ring: Vec2[], dx: number, dy: number): Ring {
  return ring.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

function contourBounds(contours: Contour[]): Bounds {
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
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

function placedContours(
  contours: Contour[],
  originX: number,
  originY: number,
): Contour[] {
  const bounds = contourBounds(contours);
  const dx = originX - bounds.minX;
  const dy = originY - bounds.minY;
  return contours.map((contour) => ({
    outer: shiftRing(contour.outer, dx, dy),
    holes: contour.holes
      .filter((h) => h.length >= 3)
      .map((h) => shiftRing(h, dx, dy)),
  }));
}

function embossContours(
  mb: MeshBuilder,
  contours: Contour[],
  zBase: number,
  zTop: number,
): void {
  for (const contour of contours) {
    if (contour.outer.length < 3) {
      continue;
    }
    addVerticalWalls(mb, contour.outer, zBase, zTop, false);
    for (const hole of contour.holes) {
      addVerticalWalls(mb, hole, zBase, zTop, true);
    }
    addPolygonFace(mb, contour.outer, zTop, contour.holes, true);
    addPolygonFace(mb, contour.outer, zBase, contour.holes, false);
  }
}

function embossQr(
  mb: MeshBuilder,
  matrix: LabelPlateQrMatrix,
  origin: { x: number; y: number },
  sizeMm: number,
  zBase: number,
  zTop: number,
): void {
  const cell = sizeMm / matrix.size;
  const inset = cell * 0.08;
  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (!matrix.data[row]?.[col]) {
        continue;
      }
      const x0 = origin.x + col * cell + inset;
      const y0 = origin.y + (matrix.size - 1 - row) * cell + inset;
      const x1 = origin.x + (col + 1) * cell - inset;
      const y1 = origin.y + (matrix.size - row) * cell - inset;
      if (x1 - x0 < 0.05 || y1 - y0 < 0.05) {
        continue;
      }
      const ring: Ring = [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: y1 },
        { x: x0, y: y1 },
      ];
      addVerticalWalls(mb, ring, zBase, zTop, false);
      addPolygonFace(mb, ring, zTop, [], true);
      addPolygonFace(mb, ring, zBase, [], false);
    }
  }
}

/** Contours at a real Overpass size — never below {@link LABEL_PLATE_TEXT_MIN_MM}. */
function lineContours(text: string, sizeMm: number): Contour[] {
  if (!text.trim()) {
    return [];
  }
  const size = clampTopTextSizeMm(sizeMm);
  if (!getTopTextFont()) {
    const width = Math.max(2, text.length * size * 0.56);
    const height = size * 0.72;
    return [
      {
        outer: [
          { x: 0, y: 0 },
          { x: width, y: 0 },
          { x: width, y: height },
          { x: 0, y: height },
        ],
        holes: [],
      },
    ];
  }
  return topTextGlyphContours(text, size);
}

/**
 * Pick the largest printable size that fits the column (and optional height cap).
 * Never returns below {@link LABEL_PLATE_TEXT_MIN_MM}.
 */
function sizeLine(
  text: string,
  targetWidthMm: number,
  maxSizeMm: number,
  maxHeightMm: number,
): { size: number; contours: Contour[]; bounds: Bounds } {
  const min = LABEL_PLATE_TEXT_MIN_MM;
  const max = Math.max(min, clampTopTextSizeMm(maxSizeMm));

  // Start at max and shrink toward min if needed — never past min.
  let size = max;
  let contours = lineContours(text, size);
  let bounds = contourBounds(contours);

  if (bounds.width > targetWidthMm && bounds.width > 0.01) {
    const scaled = size * (targetWidthMm / bounds.width);
    size = Math.max(min, Math.min(max, scaled));
    contours = lineContours(text, size);
    bounds = contourBounds(contours);
  }

  if (bounds.height > maxHeightMm && bounds.height > 0.01) {
    const scaled = size * (maxHeightMm / bounds.height);
    // If fitting the height would require sub-minimum type, keep minimum
    // and let the caller decide whether the line fits.
    size = Math.max(min, Math.min(max, scaled));
    contours = lineContours(text, size);
    bounds = contourBounds(contours);
  }

  // Grow toward the column width when there is room (preview “fill”).
  if (
    bounds.width > 0.01 &&
    bounds.width < targetWidthMm * 0.92 &&
    size < max
  ) {
    const grown = Math.min(max, size * (targetWidthMm / bounds.width));
    const trial = lineContours(text, grown);
    const trialBounds = contourBounds(trial);
    if (trialBounds.height <= maxHeightMm + 0.05) {
      size = grown;
      contours = trial;
      bounds = trialBounds;
    }
  }

  return { size, contours, bounds };
}

/**
 * Lay out plate text in SVG Y-down space using the cutout Overpass font and
 * the same minimum letter height as cutout top text.
 */
export function layoutLabelPlateText(
  content: Pick<
    LabelPlateContent,
    "title" | "subtitle" | "note" | "qr" | "alongMm" | "depthMm"
  >,
): LabelPlateTextLayout {
  const along = Math.max(4, content.alongMm);
  const depth = Math.max(3, content.depthMm);
  // Keep padding tight so two minimum-size lines can share a ~9.4 mm plate.
  const pad = Math.max(0.55, depth * 0.08);
  const qr = content.qr ?? null;
  const markSize = depth - pad * 2;
  const qrSize = qr ? Math.min(markSize, along * 0.28, 7.2) : 0;
  const textLeft = pad;
  const textRight = qr ? along - pad - qrSize - pad * 0.6 : along - pad;
  const textWidth = Math.max(3, textRight - textLeft - 0.15);
  const textHeight = Math.max(2, depth - pad * 2);
  const lineGap = Math.max(0.3, depth * 0.04);

  const candidates = [
    content.title.trim(),
    content.subtitle?.trim() ?? "",
    content.note?.trim() ?? "",
  ].filter(Boolean);

  const sized: Array<{
    text: string;
    size: number;
    contours: Contour[];
    bounds: Bounds;
  }> = [];
  const omitted: string[] = [];

  // Flat-cap sample — avoid descenders inflating the reserved band.
  const minSample = contourBounds(lineContours("H", LABEL_PLATE_TEXT_MIN_MM));
  const minLineHeight = Math.max(
    LABEL_PLATE_TEXT_MIN_MM * 0.65,
    minSample.height,
  );

  for (let i = 0; i < candidates.length; i += 1) {
    const text = candidates[i]!;
    const usedHeight = sized.reduce(
      (sum, line, index) =>
        sum + line.bounds.height + (index > 0 ? lineGap : 0),
      0,
    );
    const later = candidates.slice(i + 1);
    const reserveForLater = later.reduce((sum, laterText) => {
      const h = Math.max(
        minLineHeight,
        contourBounds(lineContours(laterText, LABEL_PLATE_TEXT_MIN_MM)).height,
      );
      return sum + h + lineGap;
    }, 0);
    const remaining =
      textHeight - usedHeight - (sized.length > 0 ? lineGap : 0);
    const heightCap = Math.max(
      minLineHeight,
      remaining - reserveForLater,
    );
    if (remaining < minLineHeight - 0.1) {
      omitted.push(text);
      continue;
    }

    // Title may grow above the floor; extras stay at/near the printable minimum.
    const maxSize =
      i === 0
        ? Math.min(12, Math.max(LABEL_PLATE_TEXT_MIN_MM, depth * 0.75))
        : LABEL_PLATE_TEXT_MIN_MM;

    const fitted = sizeLine(text, textWidth, maxSize, heightCap);
    if (fitted.bounds.height > remaining + 0.1) {
      omitted.push(text);
      continue;
    }

    sized.push({
      text,
      size: fitted.size,
      contours: fitted.contours,
      bounds: fitted.bounds,
    });
  }

  const blockHeight =
    sized.reduce((sum, line) => sum + line.bounds.height, 0) +
    Math.max(0, sized.length - 1) * lineGap;
  let cursorY = pad + Math.max(0, (textHeight - blockHeight) / 2);

  const lines: LabelPlateTextLine[] = sized.map((line) => {
    const entry: LabelPlateTextLine = {
      text: line.text,
      sizeMm: line.size,
      x: textLeft,
      y: cursorY,
      width: line.bounds.width,
      height: line.bounds.height,
    };
    cursorY += line.bounds.height + lineGap;
    return entry;
  });

  return { pad, textWidth, lines, omitted };
}

/**
 * Build a drop-in printed label plate mesh (blank + raised Overpass text/QR).
 * Letter height never goes below {@link LABEL_PLATE_TEXT_MIN_MM}.
 */
export function buildLabelPlateMesh(content: LabelPlateContent): BuiltMesh {
  const along = Math.max(4, content.alongMm);
  const depth = Math.max(3, content.depthMm);
  const thickness = Math.max(0.6, content.thicknessMm);
  const radius = Math.max(
    0,
    Math.min(content.cornerRadiusMm, along / 2, depth / 2),
  );
  const emboss = LABEL_PLATE_EMBOSS_MM;
  const zTop = thickness;
  const zEmboss = thickness + emboss;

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

  addPolygonFace(mb, outline, 0, [], false);
  addVerticalWalls(mb, outline, 0, zTop, false);
  addPolygonFace(mb, outline, zTop, [], true);

  const layout = layoutLabelPlateText(content);

  for (const line of layout.lines) {
    if (!line.text.trim()) {
      continue;
    }
    const contours = lineContours(line.text, line.sizeMm);
    // SVG Y-down → CAD Y-up for STL viewers.
    const meshY = depth - line.y - line.height;
    embossContours(
      mb,
      placedContours(contours, line.x, meshY),
      zTop,
      zEmboss,
    );
  }

  const qr = content.qr ?? null;
  if (qr) {
    const pad = layout.pad;
    const qrSize = Math.min(depth - pad * 2, along * 0.28, 7.2);
    if (qrSize > 2) {
      embossQr(
        mb,
        qr,
        { x: along - pad - qrSize, y: (depth - qrSize) / 2 },
        qrSize,
        zTop,
        zEmboss,
      );
    }
  }

  return mb.build();
}

/** Load Overpass so plate glyphs match cutout top text. */
export async function ensureLabelPlateFont(): Promise<void> {
  await ensureTopTextFont();
}
