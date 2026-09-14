import {
  GRIDFINITY,
  stackingLipProfileLevelsMm,
} from "@gridfinity-studio/gridfinity";
import {
  rectRingWithCornerRadii,
  roundedRectRing,
  type Vec3,
} from "../baseplate/meshBuilder.js";
import {
  cornerRadiiForLipSides,
  insetCornerRadii,
  type CornerRadiiMm,
  type LipSides,
} from "./lipSides.js";

export type StackingLipRing = {
  zMm: number;
  insetMm: number;
};

/** Absolute Z / inset samples for a lip whose wall top is at `lipBaseZ`. */
export function stackingLipRingsAt(lipBaseZ: number): StackingLipRing[] {
  return stackingLipProfileLevelsMm().map((level) => ({
    zMm: lipBaseZ + level.zMm,
    insetMm: level.insetMm,
  }));
}

export function roundedRectAtInset(
  widthMm: number,
  depthMm: number,
  radius: number,
  insetMm: number,
  zMm: number,
  segmentsPerCorner = 4,
): Vec3[] {
  const inset = Math.max(0, insetMm);
  const w = Math.max(widthMm - 2 * inset, widthMm * 0.15);
  const d = Math.max(depthMm - 2 * inset, depthMm * 0.15);
  const r = Math.max(radius - inset, 0.1);
  return roundedRectRing(widthMm / 2, depthMm / 2, w, d, r, zMm, segmentsPerCorner);
}

/**
 * Lip / rim ring that insets only on sides that carry a lip.
 * Cut faces stay at the outer edge so corners there remain square and flush.
 */
export function lipProfileRing(
  widthMm: number,
  depthMm: number,
  sides: LipSides,
  radius: number,
  insetMm: number,
  zMm: number,
  segmentsPerCorner = 4,
): Vec3[] {
  const inset = Math.max(0, insetMm);
  const left = sides.west ? inset : 0;
  const right = widthMm - (sides.east ? inset : 0);
  const bottom = sides.south ? inset : 0;
  const top = depthMm - (sides.north ? inset : 0);
  const w = Math.max(right - left, widthMm * 0.15);
  const d = Math.max(top - bottom, depthMm * 0.15);
  const corners = insetCornerRadii(
    cornerRadiiForLipSides(sides, radius),
    inset,
  );
  return rectRingWithCornerRadii(
    (left + right) / 2,
    (bottom + top) / 2,
    w,
    d,
    corners,
    zMm,
    segmentsPerCorner,
  );
}

/** Uniform inset with per-corner radii (cut corners already zeroed). */
export function rectAtInsetWithCornerRadii(
  widthMm: number,
  depthMm: number,
  corners: CornerRadiiMm,
  insetMm: number,
  zMm: number,
  segmentsPerCorner = 4,
): Vec3[] {
  const inset = Math.max(0, insetMm);
  const w = Math.max(widthMm - 2 * inset, widthMm * 0.15);
  const d = Math.max(depthMm - 2 * inset, depthMm * 0.15);
  return rectRingWithCornerRadii(
    widthMm / 2,
    depthMm / 2,
    w,
    d,
    insetCornerRadii(corners, inset),
    zMm,
    segmentsPerCorner,
  );
}

export function cavityTopZForLip(
  topZ: number,
  lipDesign: "none" | "default" | undefined,
): number {
  if (lipDesign !== "default") {
    return topZ;
  }
  return Math.max(0, topZ - GRIDFINITY.stackingLipHeightMm);
}
