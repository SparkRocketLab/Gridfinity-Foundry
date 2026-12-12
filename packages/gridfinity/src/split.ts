import type { GridfinityProfile } from "@gridfinity-studio/document";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import {
  normalizeSpacers,
  type BaseplateSpacersMm,
  clampGridSizeMm,
  clampUnitCount,
} from "./math.js";

export type BaseplateSegmentPlan = {
  id: string;
  /** Segment column index in the split tiling (0 = west). */
  tileCol: number;
  /** Segment row index in the split tiling (0 = south). */
  tileRow: number;
  /** Column index of the segment's SW corner cell in the total grid. */
  originCol: number;
  /** Row index of the segment's SW corner cell in the total grid. */
  originRow: number;
  unitsX: number;
  unitsY: number;
};

export type SplitBaseplatePlan = {
  totalUnitsX: number;
  totalUnitsY: number;
  maxCellsX: number;
  maxCellsY: number;
  /** Segment widths (cells) west→east. */
  widths: number[];
  /** Segment depths (cells) south→north. */
  depths: number[];
  segments: BaseplateSegmentPlan[];
  /**
   * True when grid X was packed against bed depth (and Y against bed width)
   * so a 90° print rotation fits the printer with fewer tiles.
   */
  rotateOnBed: boolean;
};

export type SplitBaseplateOptions = {
  unitsX: number;
  unitsY: number;
  buildPlateWidthMm: number;
  buildPlateDepthMm: number;
  /** When false, keep the grid as a single segment. Default true when omitted for callers that always split. */
  splitToBuildPlate?: boolean;
  /** Reserved print-bed margin (mm) when computing max cells. */
  bedMarginMm?: number;
  profile?: GridfinityProfile;
  /** Outer-edge spacers shrink the cells that fit on an edge segment. */
  spacers?: BaseplateSpacersMm;
};

/**
 * Extra spacing between segments in the 3D assembly preview (mm).
 * Export rebases each mesh to its own origin, so this does not affect STL size.
 */
export const PREVIEW_GAP_MM = 10;

export function clampBuildPlateMm(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 220;
  }
  return Math.min(600, Math.max(40, value));
}

/**
 * Partition `total` into near-equal positive integers each ≤ `maxPer`.
 * Prefers fewer segments of similar size over one max + a tiny remainder.
 */
export function partitionUnits(total: number, maxPer: number): number[] {
  if (total < 1) {
    throw new Error("total must be >= 1");
  }
  if (maxPer < 1) {
    throw new Error("maxPer must be >= 1");
  }
  if (total <= maxPer) {
    return [total];
  }
  const count = Math.ceil(total / maxPer);
  const base = Math.floor(total / count);
  const rem = total % count;
  return Array.from({ length: count }, (_, i) => base + (i < rem ? 1 : 0));
}

export function maxCellsForBed(
  bedMm: number,
  gridSizeMm: number,
  bedMarginMm = 2,
  edgeExtraMm = 0,
): number {
  const extra = Number.isFinite(edgeExtraMm) ? Math.max(0, edgeExtraMm) : 0;
  const usable = Math.max(0, bedMm - bedMarginMm - extra);
  return Math.max(1, Math.floor(usable / gridSizeMm));
}

/** Allow a hair of spacer overflow so 8×42 + 4.1 still counts on a 340 mm bed. */
const BED_FIT_EPSILON_MM = 1;

/**
 * Split a total Gridfinity grid into printable segments for a build plate.
 * When `splitToBuildPlate` is false, returns one segment for the full grid.
 */
export function splitBaseplatePlan(
  options: SplitBaseplateOptions,
): SplitBaseplatePlan {
  const profile = options.profile ?? DEFAULT_GRIDFINITY_PROFILE;
  const gridSizeMm = clampGridSizeMm(profile.gridSizeMm);
  const unitsX = clampUnitCount(options.unitsX);
  const unitsY = clampUnitCount(options.unitsY);
  const splitToBuildPlate = options.splitToBuildPlate ?? true;

  const unsplit = (): SplitBaseplatePlan => ({
    totalUnitsX: unitsX,
    totalUnitsY: unitsY,
    maxCellsX: unitsX,
    maxCellsY: unitsY,
    widths: [unitsX],
    depths: [unitsY],
    rotateOnBed: false,
    segments: [
      {
        id: "seg-0-0",
        tileCol: 0,
        tileRow: 0,
        originCol: 0,
        originRow: 0,
        unitsX,
        unitsY,
      },
    ],
  });

  if (!splitToBuildPlate) {
    return unsplit();
  }

  const bedW = clampBuildPlateMm(options.buildPlateWidthMm);
  const bedD = clampBuildPlateMm(options.buildPlateDepthMm);
  const bedMarginMm = options.bedMarginMm ?? 2;
  const spacers = normalizeSpacers(options.spacers);

  const nativeMaxX = maxCellsForBed(bedW, gridSizeMm, bedMarginMm);
  const nativeMaxY = maxCellsForBed(bedD, gridSizeMm, bedMarginMm);
  const rotatedMaxX = maxCellsForBed(bedD, gridSizeMm, bedMarginMm);
  const rotatedMaxY = maxCellsForBed(bedW, gridSizeMm, bedMarginMm);

  const native = firstFittingPlan(
    unitsX,
    unitsY,
    nativeMaxX,
    nativeMaxY,
    false,
    spacers,
    gridSizeMm,
    bedW,
    bedD,
  );
  const rotated = firstFittingPlan(
    unitsX,
    unitsY,
    rotatedMaxX,
    rotatedMaxY,
    true,
    spacers,
    gridSizeMm,
    bedW,
    bedD,
  );
  return rotated.segments.length < native.segments.length ? rotated : native;
}

function segmentOuterMm(
  plan: SplitBaseplatePlan,
  segment: BaseplateSegmentPlan,
  spacers: BaseplateSpacersMm,
  pitchMm: number,
): { widthMm: number; depthMm: number } {
  const s = spacersForSegment(plan, segment, spacers);
  return {
    widthMm: segment.unitsX * pitchMm + s.westMm + s.eastMm,
    depthMm: segment.unitsY * pitchMm + s.southMm + s.northMm,
  };
}

function sizeFitsBed(
  widthMm: number,
  depthMm: number,
  bedW: number,
  bedD: number,
): boolean {
  return (
    (widthMm <= bedW + BED_FIT_EPSILON_MM &&
      depthMm <= bedD + BED_FIT_EPSILON_MM) ||
    (depthMm <= bedW + BED_FIT_EPSILON_MM &&
      widthMm <= bedD + BED_FIT_EPSILON_MM)
  );
}

function planSegmentsFitBed(
  plan: SplitBaseplatePlan,
  spacers: BaseplateSpacersMm,
  pitchMm: number,
  bedW: number,
  bedD: number,
): boolean {
  return plan.segments.every((segment) => {
    const size = segmentOuterMm(plan, segment, spacers, pitchMm);
    return sizeFitsBed(size.widthMm, size.depthMm, bedW, bedD);
  });
}

function firstFittingPlan(
  unitsX: number,
  unitsY: number,
  maxCellsX: number,
  maxCellsY: number,
  rotateOnBed: boolean,
  spacers: BaseplateSpacersMm,
  pitchMm: number,
  bedW: number,
  bedD: number,
): SplitBaseplatePlan {
  let best: SplitBaseplatePlan | undefined;
  for (let mx = maxCellsX; mx >= 1; mx -= 1) {
    for (let my = maxCellsY; my >= 1; my -= 1) {
      const plan = tilePlan(unitsX, unitsY, mx, my, rotateOnBed);
      if (!planSegmentsFitBed(plan, spacers, pitchMm, bedW, bedD)) {
        continue;
      }
      if (!best || plan.segments.length < best.segments.length) {
        best = plan;
      }
      break;
    }
  }
  return best ?? tilePlan(unitsX, unitsY, 1, 1, rotateOnBed);
}

function tilePlan(
  unitsX: number,
  unitsY: number,
  maxCellsX: number,
  maxCellsY: number,
  rotateOnBed: boolean,
): SplitBaseplatePlan {
  const widths = partitionUnits(unitsX, maxCellsX);
  const depths = partitionUnits(unitsY, maxCellsY);
  const segments: BaseplateSegmentPlan[] = [];
  let originRow = 0;
  for (let ty = 0; ty < depths.length; ty += 1) {
    const unitsYSeg = depths[ty]!;
    let originCol = 0;
    for (let tx = 0; tx < widths.length; tx += 1) {
      const unitsXSeg = widths[tx]!;
      segments.push({
        id: `seg-${ty}-${tx}`,
        tileCol: tx,
        tileRow: ty,
        originCol,
        originRow,
        unitsX: unitsXSeg,
        unitsY: unitsYSeg,
      });
      originCol += unitsXSeg;
    }
    originRow += unitsYSeg;
  }
  return {
    totalUnitsX: unitsX,
    totalUnitsY: unitsY,
    maxCellsX,
    maxCellsY,
    widths,
    depths,
    rotateOnBed,
    segments,
  };
}

/**
 * Assembly preview placement with a visible gap between segments.
 * Export rebases each mesh locally, so this gap is preview-only.
 * Outer-edge spacers on the full plate are included in segment widths.
 */
export function segmentAssemblyOriginMm(
  plan: SplitBaseplatePlan,
  segment: BaseplateSegmentPlan,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
  spacers: BaseplateSpacersMm = normalizeSpacers(),
): { x: number; y: number } {
  const pitch = profile.gridSizeMm;
  const s = normalizeSpacers(spacers);
  const lastCol = plan.widths.length - 1;
  const lastRow = plan.depths.length - 1;
  let x = 0;
  for (let i = 0; i < segment.tileCol; i += 1) {
    const west = i === 0 ? s.westMm : 0;
    const east = i === lastCol ? s.eastMm : 0;
    x += west + plan.widths[i]! * pitch + east + PREVIEW_GAP_MM;
  }
  let y = 0;
  for (let i = 0; i < segment.tileRow; i += 1) {
    const south = i === 0 ? s.southMm : 0;
    const north = i === lastRow ? s.northMm : 0;
    y += south + plan.depths[i]! * pitch + north + PREVIEW_GAP_MM;
  }
  return { x, y };
}

/** Spacers belonging to one segment on the outer edge of the split plan. */
export function spacersForSegment(
  plan: SplitBaseplatePlan,
  segment: BaseplateSegmentPlan,
  spacers: BaseplateSpacersMm = normalizeSpacers(),
): BaseplateSpacersMm {
  const s = normalizeSpacers(spacers);
  const lastCol = plan.widths.length - 1;
  const lastRow = plan.depths.length - 1;
  return {
    westMm: segment.tileCol === 0 ? s.westMm : 0,
    eastMm: segment.tileCol === lastCol ? s.eastMm : 0,
    southMm: segment.tileRow === 0 ? s.southMm : 0,
    northMm: segment.tileRow === lastRow ? s.northMm : 0,
  };
}
