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
