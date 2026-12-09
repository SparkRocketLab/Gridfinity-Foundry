import type { GridfinityProfile } from "@gridfinity-studio/document";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  normalizeSpacers,
  type BaseplateSpacersMm,
} from "./math.js";
import type { BaseplateSegmentPlan, SplitBaseplatePlan } from "./split.js";

/**
 * Peanut interconnect — figure-8 key at edge grid intersections.
 * Sized to stay inside the lite-plate outer wall (~2.65 mm at the socket
 * throat) so receptacles do not open into bin pockets.
 * Inspired by DJR / GRIPS-style intersection peanuts (not binary-compatible).
 */
export const PEANUT = {
  /** Lobe radius of the male peanut (mm). */
  lobeRadiusMm: 1.15,
  /** Center-to-center of the two lobes (mm); must be < 2× radius for a waist. */
  centerSpacingMm: 1.5,
  /** Male peanut height; matches full-height rim receptacles (mm). */
  heightMm: GRIDFINITY.socketHeightMm,
  /** Extra radial clearance for the female slot (mm). */
  clearanceMm: 0.15,
  /** Preview / layout gap between plate and peanut strip (mm). */
  stripGapMm: 12,
  /** Gap between adjacent peanuts in the strip (mm). */
  peanutGapMm: 2,
} as const;

export type PlateEdge = "south" | "east" | "north" | "west";

export type PeanutSlotSite = {
  edge: PlateEdge;
  /** Slot center in segment-local coordinates (mm). */
  x: number;
  y: number;
  /**
   * Outward normal angle of the plate edge (radians).
   * Peanut long axis points inward (−normal).
   */
  outwardAngleRad: number;
};

/** Female slot depth from the plate bottom (mm). */
export function peanutSlotDepthMm(): number {
  return PEANUT.heightMm + PEANUT.clearanceMm;
}

/** Female lobe radius (mm). */
export function peanutSlotLobeRadiusMm(): number {
  return PEANUT.lobeRadiusMm + PEANUT.clearanceMm;
}

/** Half-length of the peanut along its long axis, center to lobe tip (mm). */
export function peanutHalfLengthMm(lobeRadius?: number): number {
  const r = lobeRadius ?? PEANUT.lobeRadiusMm;
  return PEANUT.centerSpacingMm / 2 + r;
}

/**
 * Keep slots on the straight span of a rounded-rect edge so notches do not
 * fight the corner radius.
 */
function fitsStraightEdge(
  alongMm: number,
  edgeLengthMm: number,
  cornerRadiusMm: number,
  halfPeanutMm: number,
): boolean {
  const margin = cornerRadiusMm + halfPeanutMm + 0.5;
  return alongMm >= margin && alongMm <= edgeLengthMm - margin;
}

/**
 * Edge grid intersections on one segment that receive peanut receptacles.
 * Slots sit on unit-grid vertices along outer edges that have no spacer rim
 * (spacer sides are not joinable). Rounded corners are skipped. A 1×1 plate
 * gets mid-edge slots on each non-spacer side.
 */
export function peanutSlotsForSegment(
  columns: number,
  rows: number,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
  spacers: BaseplateSpacersMm = normalizeSpacers(),
  cornerRadiusMm: number = 4,
): PeanutSlotSite[] {
  if (columns < 1 || rows < 1) {
    return [];
  }
  const pitch = profile.gridSizeMm;
  const s = normalizeSpacers(spacers);
  const gridWest = s.westMm;
  const gridSouth = s.southMm;
  const gridEast = gridWest + columns * pitch;
  const gridNorth = gridSouth + rows * pitch;
  const plateWidth = gridEast + s.eastMm;
  const plateDepth = gridNorth + s.northMm;
  const halfPeanut = peanutHalfLengthMm(peanutSlotLobeRadiusMm());

  const slots: PeanutSlotSite[] = [];

  const pushSouthNorth = (
    edge: "south" | "north",
    y: number,
    outwardAngleRad: number,
  ) => {
    if (columns === 1 && rows === 1) {
      slots.push({
        edge,
        x: (gridWest + gridEast) / 2,
        y,
        outwardAngleRad,
      });
      return;
    }
    for (let i = 0; i <= columns; i += 1) {
      const x = gridWest + i * pitch;
      if (!fitsStraightEdge(x, plateWidth, cornerRadiusMm, halfPeanut)) {
        continue;
      }
      slots.push({ edge, x, y, outwardAngleRad });
    }
  };

  const pushWestEast = (
    edge: "west" | "east",
    x: number,
    outwardAngleRad: number,
  ) => {
    if (columns === 1 && rows === 1) {
      slots.push({
        edge,
        x,
        y: (gridSouth + gridNorth) / 2,
        outwardAngleRad,
      });
      return;
    }
    for (let j = 0; j <= rows; j += 1) {
      const y = gridSouth + j * pitch;
      if (!fitsStraightEdge(y, plateDepth, cornerRadiusMm, halfPeanut)) {
        continue;
      }
      slots.push({ edge, x, y, outwardAngleRad });
    }
  };

  // Only joinable edges: skip sides that carry a spacer rim.
  if (s.southMm <= 0) {
    pushSouthNorth("south", 0, -Math.PI / 2);
  }
  if (s.northMm <= 0) {
    pushSouthNorth("north", plateDepth, Math.PI / 2);
  }
  if (s.westMm <= 0) {
    pushWestEast("west", 0, Math.PI);
  }
  if (s.eastMm <= 0) {
    pushWestEast("east", plateWidth, 0);
  }

  return slots;
}

/**
 * How many peanut keys to print for a plate (one per receptacle on each
 * segment — extras are useful when joining additional plates).
 */
export function peanutCountForPlan(
  plan: SplitBaseplatePlan,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
  spacers: BaseplateSpacersMm = normalizeSpacers(),
  spacersFor: (
    plan: SplitBaseplatePlan,
    segment: BaseplateSegmentPlan,
    spacers: BaseplateSpacersMm,
  ) => BaseplateSpacersMm,
): number {
  let total = 0;
  for (const segment of plan.segments) {
    total += peanutSlotsForSegment(
      segment.unitsX,
      segment.unitsY,
      profile,
      spacersFor(plan, segment, spacers),
    ).length;
  }
  return total;
}
