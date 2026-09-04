export {
  GRIDFINITY,
  baseplateOuterSizeMm,
  baseplateSizeMm,
  cellCenterMm,
  clampGridSizeMm,
  clampUnitCount,
  footprintMm,
  heightMm,
  magnetCentersInCell,
  socketTaperWidthMm,
  socketVerticalMm,
} from "./math.js";

export {
  buildBaseplateFeature,
  buildBinShellFeature,
  buildCavitySubtractFeature,
  buildLabelPlateFeature,
} from "./features.js";
export type {
  BaseplateOptions,
  BinShellOptions,
  CavitySubtractOptions,
  LabelPlateOptions,
} from "./features.js";
