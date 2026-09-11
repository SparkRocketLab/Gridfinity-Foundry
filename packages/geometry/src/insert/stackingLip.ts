import {
  GRIDFINITY,
  stackingLipProfileLevelsMm,
} from "@gridfinity-studio/gridfinity";
import { roundedRectRing, type Vec3 } from "../baseplate/meshBuilder.js";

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

export function cavityTopZForLip(
  topZ: number,
  lipDesign: "none" | "default" | undefined,
): number {
  if (lipDesign !== "default") {
    return topZ;
  }
  return Math.max(0, topZ - GRIDFINITY.stackingLipHeightMm);
}
