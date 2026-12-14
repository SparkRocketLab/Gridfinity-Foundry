import type { BinFrontSide, GridfinityProfile } from "@gridfinity-studio/document";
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
  /** Minimum printable wall thickness for open bins (mm). */
  wallThicknessMinMm: 0.8,
  /** Minimum solid floor above the Gridfinity socket (mm). */
  floorThicknessMinMm: 0.6,
  /** Minimum clear interior opening after walls (mm). */
  interiorClearanceMinMm: 8,
  /** Thin leftover floor at the bottom of lightweight top scoops (mm). */
  binLiteFloorShellMm: 1.0,
  /** How much higher rib tops sit above scoop floors on lightweight bins (mm). */
  binLiteScoopReliefMm: 2.4,
  /**
   * Horizontal inset of the lightweight scoop floor vs the rib opening (mm).
   * Forms a ~45° chamfer on the rib inner edge without thinning rib tops.
   */
  binLiteRibChamferMm: 1.2,
  /**
   * How far a 12 mm tape label ledge protrudes into the cavity (mm).
   * Along-wall length defaults to the full side; use labelLengthMm to override.
   */
  labelTape12DepthMm: 12.5,
  /** Depth into the cavity for a printed label plate socket (mm). */
  labelPrintedDepthMm: 11,
  /** Flat top thickness of an interior label ledge (mm). */
  labelLedgeThicknessMm: 1.2,
  /** Clearance around a seated 3D-printed label plate (mm). */
  labelPrintedSlotClearanceMm: 0.25,
  /** Inset of the plate socket from each along-wall ledge end (mm). */
  labelPrintedSlotAlongInsetMm: 0.6,
  /** Inset of the plate socket from wall and tip faces (mm). */
  labelPrintedSlotDepthInsetMm: 0.8,
  /**
   * Plan-view corner radius of the printed plate socket (mm).
   * Matching label plates should use the same (or slightly smaller) radius.
   */
  labelPrintedSlotCornerRadiusMm: 1.2,
  /**
   * Older full-side ledges inset from the compartment ends.
   * Live ledges span wall to wall. Kept so existing readers of the profile
   * still see 0.8.
   */
  labelLedgeSideInsetMm: 0.8,
  /** Minimum custom along-wall label length (mm). */
  labelLengthMinMm: 8,
  /** Default floor–wall finger scoop fillet radius (mm). */
  fingerScoopRadiusMm: 12,
  /** Minimum finger scoop radius (mm). */
  fingerScoopRadiusMinMm: 6,
  /** Maximum finger scoop radius (mm). */
  fingerScoopRadiusMaxMm: 40,
  /** Minimum custom along-wall scoop length (mm). */
  fingerScoopLengthMinMm: 12,
  /** Side inset from compartment walls for a scoop (mm). */
  fingerScoopSideInsetMm: 0.8,

  /**
   * Baseplate socket (female) profile. Matches common Gridfinity plates
   * (Zack / rebuilt lite): 0.7 mm lower 45° + 1.8 mm vertical + 2.15 mm
   * upper 45° = 4.65 mm, knife-edge top on the 42 mm grid.
   * See https://gridfinity.xyz/specification/
   */
  socketHeightMm: 4.65,
  /**
   * Lower 45° on the female socket (mm). 0.1 mm shorter than the 0.8 mm
   * male chamfer so the bin's bottom taper does not bind.
   */
  socketSmallTaperMm: 0.7,
  /** Upper 45° chamfer height (and horizontal run) below the top rim. */
  socketBigTaperMm: 2.15,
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

/**
 * Clamp wall thickness so the interior opening stays usable for the footprint.
 */
export function clampWallThicknessMm(
  value: number,
  unitsX: number,
  unitsY: number,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
): number {
  const outer = footprintMm(
    Math.max(1, unitsX),
    Math.max(1, unitsY),
    profile,
  );
  const maxWall = Math.max(
    GRIDFINITY.wallThicknessMinMm,
    (Math.min(outer.widthMm, outer.depthMm) -
      GRIDFINITY.interiorClearanceMinMm) /
      2,
  );
  if (!Number.isFinite(value)) {
    return GRIDFINITY.wallThicknessDefaultMm;
  }
  return Math.min(maxWall, Math.max(GRIDFINITY.wallThicknessMinMm, value));
}

/** Divider / interior wall thickness between compartments. */
export function clampInteriorWallThicknessMm(
  value: number,
  unitsX: number,
  unitsY: number,
  outerWallThicknessMm: number,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
): number {
  const outer = footprintMm(
    Math.max(1, unitsX),
    Math.max(1, unitsY),
    profile,
  );
  const outerWall = clampWallThicknessMm(
    outerWallThicknessMm,
    unitsX,
    unitsY,
    profile,
  );
  const usable = Math.min(outer.widthMm, outer.depthMm) - 2 * outerWall;
  const maxInner = Math.max(
    GRIDFINITY.wallThicknessMinMm,
    usable - GRIDFINITY.interiorClearanceMinMm,
  );
  if (!Number.isFinite(value)) {
    return 0.8;
  }
  return Math.min(maxInner, Math.max(GRIDFINITY.wallThicknessMinMm, value));
}

export function clampCompartmentCount(value: number, max = 12): number {
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Math.min(max, Math.max(1, Math.round(value)));
}

/**
 * Along-wall label length. `0` means span the full compartment side.
 * Positive values are clamped to a printable minimum (upper bound applied later).
 */
export function clampLabelLengthMm(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.max(GRIDFINITY.labelLengthMinMm, value);
}

/** Opposite wall for scoop defaults (labels on front → scoop on back). */
export function oppositeBinFrontSide(side: BinFrontSide): BinFrontSide {
  switch (side) {
    case "north":
      return "south";
    case "south":
      return "north";
    case "east":
      return "west";
    case "west":
      return "east";
  }
}

/**
 * Default label wall: one of the two shortest compartment sides.
 * South/north walls run along X (length ∝ unitsX / compartmentsX);
 * east/west along Y (∝ unitsY / compartmentsY).
 */
export function defaultBinLabelSide(
  unitsX: number,
  unitsY: number,
  compartmentsX = 1,
  compartmentsY = 1,
): BinFrontSide {
  const cols = Math.max(1, compartmentsX);
  const rows = Math.max(1, compartmentsY);
  const cellX = Math.max(1, unitsX) / cols;
  const cellY = Math.max(1, unitsY) / rows;
  // Prefer east/west when those compartment walls are strictly shorter.
  return cellY < cellX ? "east" : "south";
}

/** Default scoop wall: opposite the default label wall on the short axis. */
export function defaultBinScoopSide(
  unitsX: number,
  unitsY: number,
  compartmentsX = 1,
  compartmentsY = 1,
): BinFrontSide {
  return oppositeBinFrontSide(
    defaultBinLabelSide(unitsX, unitsY, compartmentsX, compartmentsY),
  );
}

/** Custom scoop length; `0` means full compartment side. */
export function clampFingerScoopLengthMm(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.max(GRIDFINITY.fingerScoopLengthMinMm, value);
}

export function clampFingerScoopOffsetMm(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(-200, Math.min(200, value));
}

export function clampFingerScoopRadiusMm(value: number): number {
  if (!Number.isFinite(value)) {
    return GRIDFINITY.fingerScoopRadiusMm;
  }
  return Math.min(
    GRIDFINITY.fingerScoopRadiusMaxMm,
    Math.max(GRIDFINITY.fingerScoopRadiusMinMm, value),
  );
}

/**
 * Effective printed-slot corner radius for a pocket of the given size (mm).
 * Clamps so short custom lengths still leave straight sides.
 */
export function labelPrintedSlotCornerRadiusMm(
  alongMm: number,
  depthMm: number,
): number {
  const halfMin = Math.min(alongMm, depthMm) / 2 - 0.05;
  if (!Number.isFinite(halfMin) || halfMin <= 0) {
    return 0;
  }
  return Math.min(GRIDFINITY.labelPrintedSlotCornerRadiusMm, halfMin);
}

export type PrintedLabelPlateSize = {
  /** Drop-in plate length along the label wall (mm). */
  alongMm: number;
  /** Drop-in plate depth into the cavity (mm). */
  depthMm: number;
  /** Plate blank thickness (mm). */
  thicknessMm: number;
  cornerRadiusMm: number;
  /** Ledge length before socket insets (mm). */
  ledgeAlongMm: number;
  /** Ledge depth before socket insets (mm). */
  ledgeDepthMm: number;
  /** Open compartment span along the label wall (mm). */
  compartmentSpanMm: number;
};

export type PrintedLabelPlateSizeOptions = {
  /** Grid units of the bin along the label wall. */
  unitsAlong: number;
  /** Divider count along that wall (`1` = undivided). */
  compartmentsAlong?: number;
  /** `0` = full compartment span; otherwise centered custom ledge length. */
  labelLengthMm?: number;
  wallThicknessMm?: number;
  interiorWallThicknessMm?: number;
  profile?: GridfinityProfile;
  clearanceMm?: number;
};

/**
 * Along-wall open span of one compartment for a bin of the given size/dividers.
 */
export function printedLabelCompartmentSpanMm(
  options: PrintedLabelPlateSizeOptions,
): number {
  const units = clampUnitCount(options.unitsAlong);
  const compartments = clampCompartmentCount(options.compartmentsAlong ?? 1);
  const profile = options.profile ?? DEFAULT_GRIDFINITY_PROFILE;
  const clearance = options.clearanceMm ?? GRIDFINITY.binClearanceMm;
  const wall = clampWallThicknessMm(
    options.wallThicknessMm ?? 1.2,
    units,
    1,
    profile,
  );
  const innerWall = clampInteriorWallThicknessMm(
    options.interiorWallThicknessMm ?? 0.8,
    units,
    1,
    wall,
    profile,
  );
  const outerAlong = units * profile.gridSizeMm - clearance;
  const innerAlong = Math.max(
    GRIDFINITY.interiorClearanceMinMm,
    outerAlong - 2 * wall,
  );
  return (innerAlong - (compartments - 1) * innerWall) / compartments;
}

/**
 * Plate (and matching socket) size for a printed label ledge cell.
 * Matches bin `labelLedgeSpecs` plateSlot math for the same inputs.
 */
export function printedLabelPlateSizeMm(
  options: PrintedLabelPlateSizeOptions,
): PrintedLabelPlateSize {
  const compartmentSpanMm = printedLabelCompartmentSpanMm(options);
  const custom = clampLabelLengthMm(options.labelLengthMm ?? 0);
  const ledgeAlongMm =
    custom > 0
      ? Math.min(Math.max(GRIDFINITY.labelLengthMinMm, custom), compartmentSpanMm)
      : compartmentSpanMm;
  const ledgeDepthMm = GRIDFINITY.labelPrintedDepthMm;
  const alongInset = GRIDFINITY.labelPrintedSlotAlongInsetMm;
  const depthInset = GRIDFINITY.labelPrintedSlotDepthInsetMm;
  const alongMm = Math.max(0, ledgeAlongMm - 2 * alongInset);
  const depthMm = Math.max(0, ledgeDepthMm - 2 * depthInset);
  return {
    alongMm,
    depthMm,
    thicknessMm: GRIDFINITY.labelLedgeThicknessMm,
    cornerRadiusMm: labelPrintedSlotCornerRadiusMm(alongMm, depthMm),
    ledgeAlongMm,
    ledgeDepthMm,
    compartmentSpanMm,
  };
}

/**
 * Socket opening cut into a ledge of the given size (after insets).
 */
export function printedLabelSlotFromLedge(
  ledgeAlongMm: number,
  ledgeDepthMm: number,
): { alongMm: number; depthMm: number; cornerRadiusMm: number } {
  const alongMm = Math.max(
    0,
    ledgeAlongMm - 2 * GRIDFINITY.labelPrintedSlotAlongInsetMm,
  );
  const depthMm = Math.max(
    0,
    ledgeDepthMm - 2 * GRIDFINITY.labelPrintedSlotDepthInsetMm,
  );
  return {
    alongMm,
    depthMm,
    cornerRadiusMm: labelPrintedSlotCornerRadiusMm(alongMm, depthMm),
  };
}

/**
 * Floor thickness above the Gridfinity socket for standalone bin styles.
 * Lightweight raises the rib floor so top-side cell scoops can recess below it.
 */
export function floorThicknessForBinStyle(
  style: "normal" | "lightweight" | "filled",
  wallThicknessMm: number,
  options?: {
    magnets?: boolean;
    lipDesign?: "default" | "none";
    heightUnits?: number;
    profile?: GridfinityProfile;
  },
): number {
  const wall = Math.max(GRIDFINITY.wallThicknessMinMm, wallThicknessMm);
  const preferred =
    style === "lightweight"
      ? Math.max(
          wall + GRIDFINITY.binLiteScoopReliefMm,
          GRIDFINITY.binLiteFloorShellMm + GRIDFINITY.binLiteScoopReliefMm,
        )
      : Math.max(1.2, wall);
  return clampFloorThicknessMm(preferred, options?.heightUnits ?? 6, {
    magnets: options?.magnets,
    lipDesign: options?.lipDesign,
    profile: options?.profile,
  });
}

/**
 * Clamp solid floor thickness above the Gridfinity socket.
 * External bin height is unchanged; thicker floors reduce usable depth.
 */
export function clampFloorThicknessMm(
  value: number,
  heightUnits: number,
  options?: {
    magnets?: boolean;
    lipDesign?: "default" | "none";
    profile?: GridfinityProfile;
  },
): number {
  const profile = options?.profile ?? DEFAULT_GRIDFINITY_PROFILE;
  const topZ = heightMm(Math.max(0.1, heightUnits), profile);
  const cavityTopZ =
    options?.lipDesign === "default"
      ? Math.max(0, topZ - GRIDFINITY.stackingLipHeightMm)
      : topZ;
  const baseZ = GRIDFINITY.baseThicknessMm;
  const magnetFloor = options?.magnets
    ? GRIDFINITY.magnetDepthMm + GRIDFINITY.magnetFloorMm
    : 0;
  const minFloor = Math.max(
    GRIDFINITY.floorThicknessMinMm,
    Math.max(0, magnetFloor - baseZ),
  );
  const maxFloor = Math.max(
    minFloor,
    cavityTopZ - baseZ - GRIDFINITY.interiorClearanceMinMm,
  );
  if (!Number.isFinite(value)) {
    return minFloor;
  }
  return Math.min(maxFloor, Math.max(minFloor, value));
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

/**
 * Split leftover for a left→right / front→back slider.
 * endShare 0 → all on start (west/south); 1 → all on end (east/north).
 */
export function spacersFromSideBias(
  budgetMm: number,
  endShare: number,
): { startMm: number; endMm: number } {
  const t = Number.isFinite(endShare) ? Math.min(1, Math.max(0, endShare)) : 0.5;
  return spacersFromBias(budgetMm, 1 - t);
}

/** Recover the end-side share (0–1) from a start/end spacer pair. */
export function endShareFromSpacers(startMm: number, endMm: number): number {
  const start = Math.max(0, Number.isFinite(startMm) ? startMm : 0);
  const end = Math.max(0, Number.isFinite(endMm) ? endMm : 0);
  const total = start + end;
  if (total <= 0) {
    return 0.5;
  }
  return Math.round((end / total) * 1000) / 1000;
}
