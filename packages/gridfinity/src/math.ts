import type { GridfinityProfile } from "@gridfinity-studio/document";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";

/** Zack Freedman's Gridfinity reference constants (mm). */
export const GRIDFINITY = {
  gridSizeMm: DEFAULT_GRIDFINITY_PROFILE.gridSizeMm,
  heightUnitMm: DEFAULT_GRIDFINITY_PROFILE.heightUnitMm,
  /** Outer bin footprint = units * gridSizeMm - clearance. */
  binClearanceMm: 0.5,
  baseThicknessMm: 4.75,
  wallThicknessDefaultMm: 1.0,
  magnetDiameterMm: DEFAULT_GRIDFINITY_PROFILE.magnetDiameterMm,
  magnetDepthMm: DEFAULT_GRIDFINITY_PROFILE.magnetDepthMm,
  magnetPitchMm: 26,
  stackingLipHeightMm: 4.4,
} as const;

export function footprintMm(
  unitsX: number,
  unitsY: number,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
  clearanceMm: number = GRIDFINITY.binClearanceMm,
): { widthMm: number; depthMm: number } {
  if (unitsX < 1 || unitsY < 1) {
    throw new Error("Gridfinity unit counts must be >= 1");
  }
  return {
    widthMm: unitsX * profile.gridSizeMm - clearanceMm,
    depthMm: unitsY * profile.gridSizeMm - clearanceMm,
  };
}

export function heightMm(
  heightUnits: number,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
): number {
  if (heightUnits < 1) {
    throw new Error("heightUnits must be >= 1");
  }
  return heightUnits * profile.heightUnitMm;
}

export function baseplateSizeMm(
  unitsX: number,
  unitsY: number,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
): { widthMm: number; depthMm: number } {
  if (unitsX < 1 || unitsY < 1) {
    throw new Error("Gridfinity unit counts must be >= 1");
  }
  return {
    widthMm: unitsX * profile.gridSizeMm,
    depthMm: unitsY * profile.gridSizeMm,
  };
}

/** Magnet hole centers in the XY plane of one grid cell, origin at cell center. */
export function magnetCentersInCell(
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
): Array<{ x: number; y: number }> {
  const half = GRIDFINITY.magnetPitchMm / 2;
  void profile;
  return [
    { x: -half, y: -half },
    { x: half, y: -half },
    { x: -half, y: half },
    { x: half, y: half },
  ];
}
