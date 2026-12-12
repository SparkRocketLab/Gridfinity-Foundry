import type { GridfinityProfile } from "@gridfinity-studio/document";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  normalizeSpacers,
  type BaseplateSpacersMm,
} from "./math.js";
import type { BaseplateSegmentPlan, SplitBaseplatePlan } from "./split.js";

/**
 * Peanut interconnect — measured from Pred / DJR “Peanut V3”
 * (`obj_3_Peanut V3_1-Strip.STEP.stl` and matching V3 baseplates).
 * Two 1.48 mm lobes 3 mm apart, joined by a 2 mm filleted waist.
 * Female slot follows that V3 size; printed male keys are 98% so they
 * press-fit the way a slicer-scaled V3 peanut does. T-junctions sit on
 * the interior web; mid-edge 1-cell slots keyhole the lite rim the same
 * way the V3 plates do.
 */
export const PEANUT = {
  /** Design extrusion width for a 0.4 mm nozzle (mm). */
  lineWidthMm: 0.4,
  /**
   * Uniform XY scale of the printed male key vs the V3 slot.
   * 98% is the fit that seats in the V3 / our female pocket.
   */
  maleScale: 0.98,
  /** Lobe radius of the V3 / female design peanut (mm). STL fits 1.477 mm. */
  lobeRadiusMm: 1.48,
  /**
   * Center-to-center of the two lobes (mm). V3: 3.000 mm.
   * Circles do not overlap; a concave fillet makes the 2 mm waist.
   */
  centerSpacingMm: 3,
  /** Width across the male waist / plate-edge throat (mm). V3: 2.01 mm. */
  waistWidthMm: 2,
  /** Male peanut height; matches full-height rim receptacles (mm). */
  heightMm: GRIDFINITY.socketHeightMm,
  /**
   * Extra radial clearance for the female slot (mm). V3 male-to-slot
   * is ~0.04 mm — a press fit, not a slip fit.
   */
  clearanceMm: 0.04,
  /** Extra inner wall behind a mid-edge slot, into the socket (mm). */
  rimPadMm: 0.8,
  /** Preview / layout gap between plate and peanut strip (mm). */
  stripGapMm: 12,
  /** Gap between adjacent peanuts in the strip (mm). */
  peanutGapMm: 2,
  /**
   * Sprue / snap-nub height (mm). Two 0.2 mm layers — thick enough to
   * stay on the bed, thin enough to twist off at the peanut waist.
   */
  raftThicknessMm: 0.4,
  /** Snap tab width into each peanut (mm). ~2 extrusion lines. */
  sprueNubWidthMm: 0.8,
  /** Snap tab length from peanut to runner (mm). */
  sprueNubLengthMm: 1.2,
  /** Spine the nubs attach to (mm). */
  sprueRunnerWidthMm: 1.4,
  /** Square mouse-ear pads at each end of the runner (mm). */
  sprueEarMm: 6,
  /** Peanuts per raft strip so a run of keys still fits a printer bed. */
  stripMaxCount: 10,
  /** Cap on extra male keys beyond one per receptacle. */
  extraMaxCount: 200,
} as const;

export function clampPeanutExtraCount(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.min(PEANUT.extraMaxCount, Math.round(value));
}

/** Printed male lobe radius (mm). */
export function peanutMaleLobeRadiusMm(): number {
  return PEANUT.lobeRadiusMm * PEANUT.maleScale;
}

/** Printed male lobe spacing (mm). */
export function peanutMaleCenterSpacingMm(): number {
  return PEANUT.centerSpacingMm * PEANUT.maleScale;
}

/** Printed male waist width (mm). */
export function peanutMaleWaistWidthMm(): number {
  return PEANUT.waistWidthMm * PEANUT.maleScale;
}

/** Printed male half-length, center to lobe tip (mm). */
export function peanutMaleHalfLengthMm(): number {
  return peanutMaleCenterSpacingMm() / 2 + peanutMaleLobeRadiusMm();
}

/** Pitch from one peanut center to the next along a sprue strip (mm). */
export function peanutStripPitchMm(): number {
  return peanutMaleHalfLengthMm() * 2 + PEANUT.peanutGapMm;
}

/**
 * Outer size of a snap-sprue strip: peanuts on the bed, runner and
 * mouse ears north of them. Depth is independent of count.
 */
export function peanutStripSizeMm(count: number): {
  widthMm: number;
  depthMm: number;
} {
  const n = Math.max(1, Math.floor(count));
  const peanutW = peanutMaleLobeRadiusMm() * 2;
  const ear = PEANUT.sprueEarMm;
  return {
    widthMm: 2 * ear + n * peanutStripPitchMm() - PEANUT.peanutGapMm,
    depthMm:
      peanutW +
      PEANUT.sprueNubLengthMm +
      Math.max(PEANUT.sprueRunnerWidthMm, ear),
  };
}

/** Split a peanut count into rafts of at most {@link PEANUT.stripMaxCount}. */
export function peanutStripBatchSizes(count: number): number[] {
  const total = Math.max(0, Math.floor(count));
  if (total <= 0) {
    return [];
  }
  const maxPer = PEANUT.stripMaxCount;
  const batches: number[] = [];
  let remaining = total;
  while (remaining > 0) {
    const n = Math.min(maxPer, remaining);
    batches.push(n);
    remaining -= n;
  }
  return batches;
}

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

/**
 * Width across the waist (mm). Female throat adds twice the radial
 * clearance to the male waist.
 */
export function peanutWaistWidthMm(
  lobeRadius: number = PEANUT.lobeRadiusMm,
  _centerSpacing: number = PEANUT.centerSpacingMm,
): number {
  const extra = 2 * (lobeRadius - PEANUT.lobeRadiusMm);
  return PEANUT.waistWidthMm + extra;
}

/** Concave fillet that blends the two lobes into {@link PEANUT.waistWidthMm}. */
export function peanutWaistFilletRadiusMm(
  lobeRadius: number = PEANUT.lobeRadiusMm,
  centerSpacing: number = PEANUT.centerSpacingMm,
  waistWidth: number = PEANUT.waistWidthMm,
): number {
  const r = lobeRadius;
  const half = centerSpacing / 2;
  const h = waistWidth / 2;
  const denom = 2 * (r - h);
  if (!(denom > 1e-9)) {
    throw new Error("Peanut waist must be narrower than the lobes");
  }
  const fillet = (half * half + h * h - r * r) / denom;
  if (!(fillet > 0)) {
    throw new Error("Peanut waist fillet is not positive");
  }
  return fillet;
}

/** Half-length of the peanut along its long axis, center to lobe tip (mm). */
export function peanutHalfLengthMm(lobeRadius?: number): number {
  const r = lobeRadius ?? PEANUT.lobeRadiusMm;
  return PEANUT.centerSpacingMm / 2 + r;
}

/**
 * True when the slot sits on an interior grid line, so the web between
 * neighboring sockets already backs the inner lobe. Mid-edge slots on a
 * 1-cell-wide plate do not have that web and need a rim pad.
 */
export function peanutSlotHasInteriorBacking(
  site: PeanutSlotSite,
  columns: number,
  rows: number,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
  spacers: BaseplateSpacersMm = normalizeSpacers(),
): boolean {
  const pitch = profile.gridSizeMm;
  const s = normalizeSpacers(spacers);
  const eps = 0.05;
  if (site.edge === "south" || site.edge === "north") {
    for (let i = 1; i < columns; i += 1) {
      if (Math.abs(site.x - (s.westMm + i * pitch)) < eps) {
        return true;
      }
    }
    return false;
  }
  for (let j = 1; j < rows; j += 1) {
    if (Math.abs(site.y - (s.southMm + j * pitch)) < eps) {
      return true;
    }
  }
  return false;
}

/** Axis-aligned inner pad behind a mid-edge slot, thickening the lite rim. */
export function peanutRimPadBounds(site: PeanutSlotSite): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  const ox = Math.cos(site.outwardAngleRad);
  const oy = Math.sin(site.outwardAngleRad);
  const tx = -oy;
  const ty = ox;
  const pad = PEANUT.rimPadMm;
  const throat = GRIDFINITY.socketBigTaperMm;
  const halfW = peanutSlotLobeRadiusMm() + 2 * PEANUT.lineWidthMm;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const along of [-halfW, halfW]) {
    for (const inward of [throat, throat + pad]) {
      const x = site.x - ox * inward + tx * along;
      const y = site.y - oy * inward + ty * along;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  return { minX, minY, maxX, maxY };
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
