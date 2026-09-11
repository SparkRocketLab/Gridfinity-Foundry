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
  /** Thin floor under each magnet pocket so magnets do not fall through. */
  magnetFloorMm: 0.6,
  /** Center-to-center spacing of the four corner magnet/screw holes. */
  magnetPitchMm: 26,
  /** M3 clearance hole (Gridfinity spec). */
  screwDiameterMm: 3,
  /** 90° countersink major diameter for M3 flat-head screws. */
  screwCountersinkDiameterMm: 6,
  /** Local floor square under each corner hole on lite plates. */
  cornerPadSizeMm: 11.5,
  /** Corner radius on magnet/screw pads. */
  cornerPadRadiusMm: 3,
  /**
   * Target wall thickness at mid-span for ultralight plates (mm).
   * Corners keep the full socket profile; only the middle of each side thins.
   */
  ultralightWallMm: 0.8,
  /**
   * Bin stacking lip (male-receiving rim on top of the bin wall).
   * Spec v5: 0.7 + 1.8 + 1.9 = 4.4 mm.
   */
  stackingLipSmallTaperMm: 0.7,
  stackingLipVerticalMm: 1.8,
  stackingLipBigTaperMm: 1.9,
  stackingLipHeightMm: 4.4,
  /** Fuse overlap when attaching the lip onto the bin wall (mm). */
  stackingLipOverlapMm: 0.1,

  /**
   * Baseplate socket (female) profile — Gridfinity rebuilt / common lite plates.
   * Lite plates use the upper 45° taper + vertical walls only (no lower taper).
   * See https://gridfinity.xyz/specification/
   */
  socketHeightMm: 5,
  /** Lower 45° chamfer on full bin bases (not used on lite baseplates). */
  socketSmallTaperMm: 0.8,
  /** Upper 45° chamfer height (and horizontal run) below the top rim. */
  socketBigTaperMm: 2.4,
  /**
   * Extra floor thickness for weighted/solid baseplates only.
   * Lite (default) plates are open-bottom and ignore this.
   */
  baseplateFloorMm: 1.2,
  socketCornerRadiusMm: 4,
} as const;

/** Vertical wall height between the two 45° tapers. */
export function socketVerticalMm(): number {
  return (
    GRIDFINITY.socketHeightMm -
    GRIDFINITY.socketSmallTaperMm -
    GRIDFINITY.socketBigTaperMm
  );
}

/** Total horizontal inset of the stacking lip profile (small + big taper). */
export function stackingLipTaperWidthMm(): number {
  return GRIDFINITY.stackingLipSmallTaperMm + GRIDFINITY.stackingLipBigTaperMm;
}

/**
 * Inner-inset / Z samples for the standard Gridfinity stacking lip,
 * relative to the top of the bin wall (lip base).
 */
export function stackingLipProfileLevelsMm(): Array<{
  zMm: number;
  insetMm: number;
}> {
  const small = GRIDFINITY.stackingLipSmallTaperMm;
  const vertical = GRIDFINITY.stackingLipVerticalMm;
  const big = GRIDFINITY.stackingLipBigTaperMm;
  const taperWidth = stackingLipTaperWidthMm();
  return [
    { zMm: 0, insetMm: taperWidth },
    { zMm: small, insetMm: big },
    { zMm: small + vertical, insetMm: big },
    { zMm: GRIDFINITY.stackingLipHeightMm, insetMm: 0 },
  ];
}

/** Total horizontal inset of both tapers (big + small). */
export function socketTaperWidthMm(): number {
  return GRIDFINITY.socketSmallTaperMm + GRIDFINITY.socketBigTaperMm;
}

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
  if (!Number.isFinite(heightUnits) || heightUnits <= 0) {
    throw new Error("heightUnits must be > 0");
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

export type BaseplateSpacersMm = {
  westMm: number;
  eastMm: number;
  southMm: number;
  northMm: number;
};

export function clampSpacerMm(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.min(500, value);
}

export function normalizeSpacers(
  spacers?: Partial<BaseplateSpacersMm>,
): BaseplateSpacersMm {
  return {
    westMm: clampSpacerMm(spacers?.westMm ?? 0),
    eastMm: clampSpacerMm(spacers?.eastMm ?? 0),
    southMm: clampSpacerMm(spacers?.southMm ?? 0),
    northMm: clampSpacerMm(spacers?.northMm ?? 0),
  };
}

/**
 * Outer envelope for a lite (open-bottom) baseplate.
 * Height is the socket profile, plus corner-pad thickness when magnets/screws are on.
 * Optional edge spacers expand the XY footprint beyond the unit grid.
 */
export function baseplateOuterSizeMm(
  columns: number,
  rows: number,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
  spacers: BaseplateSpacersMm = normalizeSpacers(),
  options?: { magnets?: boolean; screws?: boolean },
): { widthMm: number; depthMm: number; heightMm: number } {
  const size = baseplateSizeMm(columns, rows, profile);
  const s = normalizeSpacers(spacers);
  return {
    widthMm: size.widthMm + s.westMm + s.eastMm,
    depthMm: size.depthMm + s.southMm + s.northMm,
    heightMm:
      GRIDFINITY.socketHeightMm +
      cornerPadHeightMm(options?.magnets === true, options?.screws === true, profile),
  };
}

/** Thickness of the local corner pads used for magnet / screw holes. */
export function cornerPadHeightMm(
  magnets: boolean,
  screws: boolean,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
): number {
  if (!magnets && !screws) {
    return 0;
  }
  if (magnets) {
    return profile.magnetDepthMm + GRIDFINITY.magnetFloorMm;
  }
  return Math.min(2.4, profile.magnetDepthMm);
}

/**
 * Center of cell (col, row) in plate coordinates.
 * Origin at the plate corner; X along columns, Y along rows; cell (0,0) is min X/Y.
 */
export function cellCenterMm(
  col: number,
  row: number,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
): { x: number; y: number } {
  if (col < 0 || row < 0) {
    throw new Error("Cell indices must be >= 0");
  }
  const pitch = profile.gridSizeMm;
  return {
    x: (col + 0.5) * pitch,
    y: (row + 0.5) * pitch,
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

/** Clamp generator inputs used by UI and commands. */
export function clampGridSizeMm(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return DEFAULT_GRIDFINITY_PROFILE.gridSizeMm;
  }
  return Math.min(100, Math.max(10, value));
}

export function clampUnitCount(value: number, max = 50): number {
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Math.min(max, Math.max(1, Math.round(value)));
}

export function clampDrawerMm(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return DEFAULT_GRIDFINITY_PROFILE.gridSizeMm;
  }
  return Math.min(2000, Math.max(10, value));
}

/** Air gap left between plate outer edge and drawer wall (each side). */
export const DRAWER_EDGE_CLEARANCE_MM = 1.5;

export type DrawerFitResult = {
  unitsX: number;
  unitsY: number;
  usedWidthMm: number;
  usedDepthMm: number;
  /** Space available for end spacers after edge clearance (mm). */
  spacerBudgetWidthMm: number;
  spacerBudgetDepthMm: number;
  leftoverWidthMm: number;
  leftoverDepthMm: number;
};

/**
 * Fit as many grid units as possible into a drawer opening, reserving
 * {@link DRAWER_EDGE_CLEARANCE_MM} on each side.
 */
export function unitsFromDrawerMm(
  widthMm: number,
  depthMm: number,
  gridSizeMm: number,
  edgeClearanceMm: number = DRAWER_EDGE_CLEARANCE_MM,
): DrawerFitResult {
  const pitch = clampGridSizeMm(gridSizeMm);
  const width = clampDrawerMm(widthMm);
  const depth = clampDrawerMm(depthMm);
  const clear = Math.max(0, edgeClearanceMm) * 2;
  const usableWidth = Math.max(0, width - clear);
  const usableDepth = Math.max(0, depth - clear);
  const unitsX = clampUnitCount(Math.floor(usableWidth / pitch));
  const unitsY = clampUnitCount(Math.floor(usableDepth / pitch));
  const usedWidthMm = unitsX * pitch;
  const usedDepthMm = unitsY * pitch;
  const spacerBudgetWidthMm = Math.max(0, usableWidth - usedWidthMm);
  const spacerBudgetDepthMm = Math.max(0, usableDepth - usedDepthMm);
  return {
    unitsX,
    unitsY,
    usedWidthMm,
    usedDepthMm,
    spacerBudgetWidthMm,
    spacerBudgetDepthMm,
    leftoverWidthMm: spacerBudgetWidthMm + clear,
    leftoverDepthMm: spacerBudgetDepthMm + clear,
  };
}

/**
 * Split a spacer budget across start/end edges.
 * bias 0 → all on end; 0.5 → equal; 1 → all on start.
 */
export function spacersFromBias(
  budgetMm: number,
  bias: number,
): { startMm: number; endMm: number } {
  const budget = Math.max(0, Number.isFinite(budgetMm) ? budgetMm : 0);
  const t = Number.isFinite(bias) ? Math.min(1, Math.max(0, bias)) : 0.5;
  const startMm = Math.round(budget * t * 1000) / 1000;
  const endMm = Math.round((budget - startMm) * 1000) / 1000;
  return { startMm, endMm };
}
