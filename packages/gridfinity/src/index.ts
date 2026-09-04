export {
  GRIDFINITY,
  baseplateOuterSizeMm,
  baseplateSizeMm,
  cellCenterMm,
  clampDrawerMm,
  clampGridSizeMm,
  clampUnitCount,
  footprintMm,
  heightMm,
  magnetCentersInCell,
  socketTaperWidthMm,
  socketVerticalMm,
  unitsFromDrawerMm,
} from "./math.js";

export {
  DEFAULT_BUILD_PLATE_MM,
  buildBaseplateFeature,
  buildBinShellFeature,
  buildCavitySubtractFeature,
  buildLabelPlateFeature,
  normalizeBaseplateFeature,
} from "./features.js";
export type {
  BaseplateOptions,
  BinShellOptions,
  CavitySubtractOptions,
  LabelPlateOptions,
} from "./features.js";

export {
  PREVIEW_GAP_MM,
  clampBuildPlateMm,
  maxCellsForBed,
  partitionUnits,
  segmentAssemblyOriginMm,
  splitBaseplatePlan,
} from "./split.js";
export type {
  BaseplateSegmentPlan,
  SplitBaseplateOptions,
  SplitBaseplatePlan,
} from "./split.js";
