import type {
  BaseplateSegmentPlan,
  SplitBaseplatePlan,
} from "@gridfinity-studio/gridfinity";

/** Which outer edges of a tray carry the stacking lip. */
export type LipSides = {
  west: boolean;
  east: boolean;
  south: boolean;
  north: boolean;
};

/** Per-corner radii in the NE → NW → SW → SE ring order. */
export type CornerRadiiMm = {
  ne: number;
  nw: number;
  sw: number;
  se: number;
};

export const ALL_LIP_SIDES: LipSides = {
  west: true,
  east: true,
  south: true,
  north: true,
};

export function hasAllLipSides(sides: LipSides): boolean {
  return sides.west && sides.east && sides.south && sides.north;
}

export function hasAnyLipSide(sides: LipSides): boolean {
  return sides.west || sides.east || sides.south || sides.north;
}

/**
 * Outer Gridfinity corners stay rounded only where two lip sides meet.
 * Corners that touch a cut / no-lip side are square (radius 0).
 */
export function cornerRadiiForLipSides(
  sides: LipSides,
  radius: number,
): CornerRadiiMm {
  const r = Math.max(0, radius);
  return {
    ne: sides.north && sides.east ? r : 0,
    nw: sides.north && sides.west ? r : 0,
    sw: sides.south && sides.west ? r : 0,
    se: sides.south && sides.east ? r : 0,
  };
}

/** Shrink each corner radius by a uniform inset (floors at 0). */
export function insetCornerRadii(
  corners: CornerRadiiMm,
  insetMm: number,
): CornerRadiiMm {
  const inset = Math.max(0, insetMm);
  const shrink = (radius: number) => Math.max(0, radius - inset);
  return {
    ne: shrink(corners.ne),
    nw: shrink(corners.nw),
    sw: shrink(corners.sw),
    se: shrink(corners.se),
  };
}

/** Outer plate edges keep a lip; faces produced by a build-plate cut do not. */
export function lipSidesForSegment(
  plan: SplitBaseplatePlan,
  segment: BaseplateSegmentPlan,
): LipSides {
  if (plan.segments.length <= 1) {
    return ALL_LIP_SIDES;
  }
  return {
    west: segment.originCol === 0,
    east: segment.originCol + segment.unitsX >= plan.totalUnitsX,
    south: segment.originRow === 0,
    north: segment.originRow + segment.unitsY >= plan.totalUnitsY,
  };
}

/** Classify a perimeter edge by its midpoint against the outer footprint. */
export function lipSideForEdgeMidpoint(
  midX: number,
  midY: number,
  widthMm: number,
  depthMm: number,
): keyof LipSides {
  const distW = midX;
  const distE = widthMm - midX;
  const distS = midY;
  const distN = depthMm - midY;
  const nearest = Math.min(distW, distE, distS, distN);
  if (nearest === distW) {
    return "west";
  }
  if (nearest === distE) {
    return "east";
  }
  if (nearest === distS) {
    return "south";
  }
  return "north";
}

/**
 * Classify a perimeter edge by its direction so lip runs reach cut corners.
 * Midpoint-to-boundary alone mis-labels the last segment of an adjacent lip as
 * the cut face and stops the lip short of the edge.
 */
export function lipSideForEdge(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  widthMm: number,
  depthMm: number,
): keyof LipSides {
  const dx = Math.abs(bx - ax);
  const dy = Math.abs(by - ay);
  const midX = (ax + bx) / 2;
  const midY = (ay + by) / 2;
  if (dx >= dy) {
    return midY < depthMm * 0.5 ? "south" : "north";
  }
  return midX < widthMm * 0.5 ? "west" : "east";
}
