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
): number {
  const usable = Math.max(0, bedMm - bedMarginMm);
  return Math.max(1, Math.floor(usable / gridSizeMm));
}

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

  if (!splitToBuildPlate) {
    return {
      totalUnitsX: unitsX,
      totalUnitsY: unitsY,
      maxCellsX: unitsX,
      maxCellsY: unitsY,
      widths: [unitsX],
      depths: [unitsY],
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
    };
  }

  const bedW = clampBuildPlateMm(options.buildPlateWidthMm);
  const bedD = clampBuildPlateMm(options.buildPlateDepthMm);
  const bedMarginMm = options.bedMarginMm ?? 2;

  const maxCellsX = maxCellsForBed(bedW, gridSizeMm, bedMarginMm);
  const maxCellsY = maxCellsForBed(bedD, gridSizeMm, bedMarginMm);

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
