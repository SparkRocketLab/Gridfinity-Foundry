import type { Polygon, Transform2D, Vec2 } from "@gridfinity-studio/document";
import { applyTransform2D, polygonBounds } from "@gridfinity-studio/document";

export const FINGER_NOTCH_DIAMETER_MM = 20;
export const FINGER_NOTCH_DIAMETER_MIN_MM = 4;
export const FINGER_NOTCH_DIAMETER_MAX_MM = 80;
export const FINGER_NOTCH_ARC_SEGMENTS = 16;
export const FINGER_NOTCH_LENGTH_DEFAULT_MM = 40;
export const FINGER_NOTCH_ABOVE_POCKET_MM = 2;
export const FINGER_NOTCH_BOTTOM_RADIUS_MM = FINGER_NOTCH_DIAMETER_MM / 2;

export function clampFingerNotchDiameterMm(diameterMm: number): number {
  if (!Number.isFinite(diameterMm)) {
    return FINGER_NOTCH_DIAMETER_MM;
  }
  return Math.min(
    FINGER_NOTCH_DIAMETER_MAX_MM,
    Math.max(FINGER_NOTCH_DIAMETER_MIN_MM, diameterMm),
  );
}

export function clampFingerNotchLengthMm(
  lengthMm: number,
  diameterMm: number = FINGER_NOTCH_DIAMETER_MM,
): number {
  const diameter = clampFingerNotchDiameterMm(diameterMm);
  if (!Number.isFinite(lengthMm)) {
    return Math.max(diameter, FINGER_NOTCH_LENGTH_DEFAULT_MM);
  }
  return Math.min(300, Math.max(diameter, lengthMm));
}

export function fingerNotchDepthMm(pocketDepthMm: number): number {
  const pocket = Number.isFinite(pocketDepthMm) ? Math.max(0.4, pocketDepthMm) : 20;
  return Math.max(0.4, pocket - FINGER_NOTCH_ABOVE_POCKET_MM);
}

export function fingerNotchLengthMm(points: Vec2[]): number {
  const bounds = polygonBounds(points);
  return Math.max(0, bounds.maxX - bounds.minX);
}

/** Local slot width (rounded-end diameter) from a stadium outline. */
export function fingerNotchDiameterMm(points: Vec2[]): number {
  const bounds = polygonBounds(points);
  return Math.max(1, bounds.maxY - bounds.minY);
}

/** Stadium slot along X, rounded ends, expandable length. */
export function fingerNotchPoints(
  diameterMm: number = FINGER_NOTCH_DIAMETER_MM,
  lengthMm: number = FINGER_NOTCH_LENGTH_DEFAULT_MM,
  segments: number = FINGER_NOTCH_ARC_SEGMENTS,
): Vec2[] {
  const diameter = clampFingerNotchDiameterMm(diameterMm);
  const radius = diameter / 2;
  const length = clampFingerNotchLengthMm(lengthMm, diameter);
  const halfStraight = Math.max(0, length - diameter) / 2;
  const steps = Math.max(8, Math.round(segments));
  const points: Vec2[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI) / steps;
    points.push({
      x: halfStraight + radius * Math.cos(angle),
      y: radius * Math.sin(angle),
    });
  }
  for (let i = 0; i <= steps; i += 1) {
    const angle = Math.PI / 2 + (i * Math.PI) / steps;
    points.push({
      x: -halfStraight + radius * Math.cos(angle),
      y: radius * Math.sin(angle),
    });
  }
  return points;
}

export function fingerNotchPolygon(
  id: string,
  diameterMm: number = FINGER_NOTCH_DIAMETER_MM,
  lengthMm: number = FINGER_NOTCH_LENGTH_DEFAULT_MM,
): Polygon {
  return {
    id,
    points: fingerNotchPoints(diameterMm, lengthMm),
  };
}

export function isBuiltinShape(tool: { builtinShape?: string }): boolean {
  return tool.builtinShape != null;
}

/** Finger-notch accessory (U-trough); skipped by packing and rim bounds. */
export function isFingerNotch(tool: { builtinShape?: string }): boolean {
  return tool.builtinShape === "fingerNotch";
}

/** Generated prism cutouts that pack and validate like photo traces. */
export function isBuiltinPocketShape(tool: { builtinShape?: string }): boolean {
  const kind = tool.builtinShape;
  return (
    kind === "circle" ||
    kind === "square" ||
    kind === "rectangle" ||
    kind === "hexagon"
  );
}

export type FingerNotchEnd = "minus" | "plus";

/** Local tips of the two end radii, along the slot axis. */
export function fingerNotchEndLocals(
  lengthMm: number,
  diameterMm: number = FINGER_NOTCH_DIAMETER_MM,
): {
  minus: Vec2;
  plus: Vec2;
} {
  const half = clampFingerNotchLengthMm(lengthMm, diameterMm) / 2;
  return {
    minus: { x: -half, y: 0 },
    plus: { x: half, y: 0 },
  };
}

export function fingerNotchFromSegment(
  a: Vec2,
  b: Vec2,
  diameterMm: number = FINGER_NOTCH_DIAMETER_MM,
): { lengthMm: number; transform: Transform2D } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const ux = dist > 1e-6 ? dx / dist : 1;
  const uy = dist > 1e-6 ? dy / dist : 0;
  const lengthMm = clampFingerNotchLengthMm(dist, diameterMm);
  const plus = {
    x: a.x + ux * lengthMm,
    y: a.y + uy * lengthMm,
  };
  return {
    lengthMm,
    transform: {
      translation: {
        x: (a.x + plus.x) / 2,
        y: (a.y + plus.y) / 2,
      },
      rotationDeg: (Math.atan2(uy, ux) * 180) / Math.PI,
      scale: { x: 1, y: 1 },
      mirrored: false,
    },
  };
}

/** Keep the opposite end radius fixed while dragging one handle; length and angle follow the cursor. */
export function fingerNotchByMovingEnd(
  lengthMm: number,
  transform: Transform2D,
  end: FingerNotchEnd,
  world: Vec2,
  diameterMm: number = FINGER_NOTCH_DIAMETER_MM,
): { lengthMm: number; transform: Transform2D } {
  const ends = fingerNotchEndLocals(lengthMm, diameterMm);
  const minusW = applyTransform2D(ends.minus, transform);
  const plusW = applyTransform2D(ends.plus, transform);
  const fixed = end === "plus" ? minusW : plusW;
  const dx = world.x - fixed.x;
  const dy = world.y - fixed.y;
  const dist = Math.hypot(dx, dy);
  const ux = dist > 1e-6 ? dx / dist : 1;
  const uy = dist > 1e-6 ? dy / dist : 0;
  const nextLength = clampFingerNotchLengthMm(dist, diameterMm);
  const moving = {
    x: fixed.x + ux * nextLength,
    y: fixed.y + uy * nextLength,
  };
  return end === "plus"
    ? fingerNotchFromSegment(fixed, moving, diameterMm)
    : fingerNotchFromSegment(moving, fixed, diameterMm);
}

export const POCKET_SHAPE_SIZE_DEFAULT_MM = 20;
export const POCKET_SHAPE_SIZE_MIN_MM = 2;
export const POCKET_SHAPE_SIZE_MAX_MM = 200;
export const RECTANGLE_WIDTH_DEFAULT_MM = 30;
export const RECTANGLE_DEPTH_DEFAULT_MM = 20;
export const CIRCLE_SEGMENTS = 48;

export type PocketShapeKind = "circle" | "square" | "rectangle" | "hexagon";

export function clampPocketShapeSizeMm(sizeMm: number): number {
  if (!Number.isFinite(sizeMm)) {
    return POCKET_SHAPE_SIZE_DEFAULT_MM;
  }
  return Math.min(
    POCKET_SHAPE_SIZE_MAX_MM,
    Math.max(POCKET_SHAPE_SIZE_MIN_MM, sizeMm),
  );
}

export function circlePoints(
  diameterMm: number = POCKET_SHAPE_SIZE_DEFAULT_MM,
  segments: number = CIRCLE_SEGMENTS,
): Vec2[] {
  const diameter = clampPocketShapeSizeMm(diameterMm);
  const radius = diameter / 2;
  const steps = Math.max(12, Math.round(segments));
  const points: Vec2[] = [];
  for (let i = 0; i < steps; i += 1) {
    const angle = (i * 2 * Math.PI) / steps;
    points.push({
      x: radius * Math.cos(angle),
      y: radius * Math.sin(angle),
    });
  }
  return points;
}

export function squarePoints(
  sizeMm: number = POCKET_SHAPE_SIZE_DEFAULT_MM,
): Vec2[] {
  const half = clampPocketShapeSizeMm(sizeMm) / 2;
  return [
    { x: half, y: -half },
    { x: half, y: half },
    { x: -half, y: half },
    { x: -half, y: -half },
  ];
}

export function rectanglePoints(
  widthMm: number = RECTANGLE_WIDTH_DEFAULT_MM,
  depthMm: number = RECTANGLE_DEPTH_DEFAULT_MM,
): Vec2[] {
  const halfW = clampPocketShapeSizeMm(widthMm) / 2;
  const halfD = clampPocketShapeSizeMm(depthMm) / 2;
  return [
    { x: halfW, y: -halfD },
    { x: halfW, y: halfD },
    { x: -halfW, y: halfD },
    { x: -halfW, y: -halfD },
  ];
}

/** Flat-top hexagon; `sizeMm` is flat-to-flat distance. */
export function hexagonPoints(
  sizeMm: number = POCKET_SHAPE_SIZE_DEFAULT_MM,
): Vec2[] {
  const flatToFlat = clampPocketShapeSizeMm(sizeMm);
  const radius = flatToFlat / Math.sqrt(3);
  const points: Vec2[] = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (i * Math.PI) / 3;
    points.push({
      x: radius * Math.cos(angle),
      y: radius * Math.sin(angle),
    });
  }
  return points;
}

export function circlePolygon(id: string, diameterMm?: number): Polygon {
  return { id, points: circlePoints(diameterMm) };
}

export function squarePolygon(id: string, sizeMm?: number): Polygon {
  return { id, points: squarePoints(sizeMm) };
}

export function rectanglePolygon(
  id: string,
  widthMm?: number,
  depthMm?: number,
): Polygon {
  return { id, points: rectanglePoints(widthMm, depthMm) };
}

export function hexagonPolygon(id: string, sizeMm?: number): Polygon {
  return { id, points: hexagonPoints(sizeMm) };
}

export function pocketShapeSizeFromOutline(
  kind: PocketShapeKind,
  points: Vec2[],
): { sizeMm: number; widthMm: number; depthMm: number } {
  const bounds = polygonBounds(points);
  const widthMm = Math.max(0, bounds.maxX - bounds.minX);
  const depthMm = Math.max(0, bounds.maxY - bounds.minY);
  if (kind === "rectangle") {
    return {
      sizeMm: Math.max(widthMm, depthMm),
      widthMm,
      depthMm,
    };
  }
  if (kind === "hexagon") {
    const sizeMm = Math.min(widthMm, depthMm);
    return { sizeMm, widthMm, depthMm };
  }
  const sizeMm = Math.max(widthMm, depthMm);
  return { sizeMm, widthMm: sizeMm, depthMm: sizeMm };
}

export function pocketShapePolygon(
  kind: PocketShapeKind,
  id: string,
  size: { sizeMm?: number; widthMm?: number; depthMm?: number },
): Polygon {
  if (kind === "circle") {
    return circlePolygon(id, size.sizeMm ?? size.widthMm);
  }
  if (kind === "square") {
    return squarePolygon(id, size.sizeMm ?? size.widthMm);
  }
  if (kind === "hexagon") {
    return hexagonPolygon(id, size.sizeMm ?? size.widthMm);
  }
  return rectanglePolygon(
    id,
    size.widthMm ?? size.sizeMm ?? RECTANGLE_WIDTH_DEFAULT_MM,
    size.depthMm ?? size.sizeMm ?? RECTANGLE_DEPTH_DEFAULT_MM,
  );
}

export function pocketShapeLabel(kind: PocketShapeKind): string {
  switch (kind) {
    case "circle":
      return "Circle";
    case "square":
      return "Square";
    case "rectangle":
      return "Rectangle";
    case "hexagon":
      return "Hexagon";
    default:
      return "Shape";
  }
}

export const TOP_TEXT_EXTRUDE_MM = 1;
/** How far the STEP emboss sinks into the rim so fuse merges as one solid. */
export const TOP_TEXT_FUSE_OVERLAP_MM = 0.4;
export const TOP_TEXT_SIZE_DEFAULT_MM = 8;
export const TOP_TEXT_SIZE_MIN_MM = 5;
export const TOP_TEXT_SIZE_MAX_MM = 60;
export const TOP_TEXT_CONTENT_DEFAULT = "Label";
export const TOP_TEXT_CONTENT_MAX_LEN = 48;
/** @deprecated Prefer measureTopTextBox; kept for tests/fallback. */
export const TOP_TEXT_CHAR_WIDTH_RATIO = 0.48;

export function isTopText(tool: { builtinShape?: string }): boolean {
  return tool.builtinShape === "topText";
}

/** Layout accessories skipped by packing / global pocket depth. */
export function isLayoutAccessory(tool: { builtinShape?: string }): boolean {
  return isFingerNotch(tool) || isTopText(tool);
}

/** True when the tool is an imported 3D mesh cutout (not a 2D outline). */
export function isMeshTool(tool: {
  meshBoundsMm?: { sizeX: number; sizeY: number; sizeZ: number };
}): boolean {
  return tool.meshBoundsMm != null;
}

/** Fraction of mesh height sunk below the cavity top (half-bury default). */
export const MESH_EMBED_FRACTION = 0.5;

export type MeshLayoutFace =
  | "front"
  | "back"
  | "left"
  | "right"
  | "top"
  | "bottom";

/** Legacy face names from schema ≤11. */
type LegacyMeshLayoutFace = MeshLayoutFace | "side";

export type MeshCutoutMode = "2d" | "3d";

export function normalizeMeshCutoutMode(
  mode: MeshCutoutMode | undefined,
): MeshCutoutMode {
  return mode === "2d" ? "2d" : "3d";
}

export function normalizeMeshLayoutFace(
  face: LegacyMeshLayoutFace | undefined,
): MeshLayoutFace {
  if (face === "side") {
    return "left";
  }
  if (
    face === "front" ||
    face === "back" ||
    face === "left" ||
    face === "right" ||
    face === "top" ||
    face === "bottom"
  ) {
    return face;
  }
  return "bottom";
}

/**
 * Remap imported AABB into layout footprint (sizeX/sizeY) and burial axis
 * (sizeZ) for the chosen down-face.
 */
export function meshBoundsForLayoutFace(
  bounds: { sizeX: number; sizeY: number; sizeZ: number },
  face: LegacyMeshLayoutFace | undefined,
): { sizeX: number; sizeY: number; sizeZ: number } {
  const f = normalizeMeshLayoutFace(face);
  if (f === "front" || f === "back") {
    // Front/back down: footprint X×Z, burial along Y.
    return { sizeX: bounds.sizeX, sizeY: bounds.sizeZ, sizeZ: bounds.sizeY };
  }
  if (f === "left" || f === "right") {
    // Left/right down: footprint Y×Z, burial along X.
    return { sizeX: bounds.sizeY, sizeY: bounds.sizeZ, sizeZ: bounds.sizeX };
  }
  // Top/bottom down: footprint X×Y, burial along Z.
  return { sizeX: bounds.sizeX, sizeY: bounds.sizeY, sizeZ: bounds.sizeZ };
}

/** Pocket depth for a half-buried mesh (burial axis + clearance). */
export function meshPocketDepthMm(
  burialSizeZ: number,
  clearanceMm = 0,
  embedFraction = MESH_EMBED_FRACTION,
): number {
  const clear = Math.max(0, clearanceMm);
  const frac = Math.min(1, Math.max(0.05, embedFraction));
  return Math.max(0.5, burialSizeZ) * frac + clear;
}

/**
 * Degrees to rotate the imported solid so the chosen face points down (−Z)
 * before the 2D layout transform is applied.
 */
export function meshFacePreRotation(
  face: LegacyMeshLayoutFace | undefined,
): { angleDeg: number; axis: [number, number, number] } | null {
  const f = normalizeMeshLayoutFace(face);
  switch (f) {
    case "front":
      return { angleDeg: 90, axis: [1, 0, 0] };
    case "back":
      return { angleDeg: -90, axis: [1, 0, 0] };
    case "left":
      return { angleDeg: -90, axis: [0, 1, 0] };
    case "right":
      return { angleDeg: 90, axis: [0, 1, 0] };
    case "top":
      return { angleDeg: 180, axis: [1, 0, 0] };
    case "bottom":
    default:
      return null;
  }
}

/** Rectangle footprint for layout packing, grown by clearance on XY. */
export function meshFootprintPoints(
  bounds: { sizeX: number; sizeY: number },
  clearanceMm = 0,
): Array<{ x: number; y: number }> {
  const clear = Math.max(0, clearanceMm);
  const hx = Math.max(0.5, bounds.sizeX) / 2 + clear;
  const hy = Math.max(0.5, bounds.sizeY) / 2 + clear;
  return [
    { x: -hx, y: -hy },
    { x: hx, y: -hy },
    { x: hx, y: hy },
    { x: -hx, y: hy },
  ];
}

export function meshFootprintPolygon(
  id: string,
  bounds: { sizeX: number; sizeY: number },
  clearanceMm = 0,
): Polygon {
  return {
    id,
    points: meshFootprintPoints(bounds, clearanceMm),
  };
}

export function clampTopTextSizeMm(sizeMm: number): number {
  if (!Number.isFinite(sizeMm)) {
    return TOP_TEXT_SIZE_DEFAULT_MM;
  }
  return Math.min(
    TOP_TEXT_SIZE_MAX_MM,
    Math.max(TOP_TEXT_SIZE_MIN_MM, sizeMm),
  );
}

/**
 * Preserve user typing (including spaces). Empty string is allowed.
 * Only strips newlines/tabs and caps length — does not force a default label.
 */
export function sanitizeTopTextContent(content: string): string {
  return content
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, TOP_TEXT_CONTENT_MAX_LEN);
}

/** True when there is at least one non-whitespace glyph to emboss. */
export function hasTopTextContent(content: string | undefined): boolean {
  return sanitizeTopTextContent(content ?? "").trim().length > 0;
}

/**
 * @deprecated Use sanitizeTopTextContent. Kept for call sites that want a
 * non-empty display fallback when adding a new label.
 */
export function normalizeTopTextContent(content: string): string {
  const next = sanitizeTopTextContent(content).trim();
  return next.length > 0 ? next : TOP_TEXT_CONTENT_DEFAULT;
}
