export {
  GRIDFINITY,
  DRAWER_EDGE_CLEARANCE_MM,
  baseplateOuterSizeMm,
  baseplateSizeMm,
  cellCenterMm,
  clampCompartmentCount,
  clampDrawerMm,
  clampFloorThicknessMm,
  clampGridSizeMm,
  clampInteriorWallThicknessMm,
  clampSpacerMm,
  clampUnitCount,
  clampWallThicknessMm,
  floorThicknessForBinStyle,
  cornerPadHeightMm,
  footprintMm,
  heightMm,
  magnetCentersInCell,
  normalizeSpacers,
  socketTaperWidthMm,
  socketVerticalMm,
  spacersFromBias,
  stackingLipProfileLevelsMm,
  stackingLipTaperWidthMm,
  unitsFromDrawerMm,
} from "./math.js";
export type { BaseplateSpacersMm, DrawerFitResult } from "./math.js";

export {
  DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
  DEFAULT_BIN_WALL_THICKNESS_MM,
  DEFAULT_BUILD_PLATE_MM,
  DEFAULT_INSERT_BUILD_PLATE_MM,
  buildBaseplateFeature,
  buildBinShellFeature,
  buildCavitySubtractFeature,
  buildLabelPlateFeature,
  normalizeBaseplateFeature,
  normalizeBinShellFeature,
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
  spacersForSegment,
  splitBaseplatePlan,
} from "./split.js";
export type {
  BaseplateSegmentPlan,
  SplitBaseplateOptions,
  SplitBaseplatePlan,
} from "./split.js";

export {
  PEANUT,
  peanutCountForPlan,
  peanutHalfLengthMm,
  peanutSlotDepthMm,
  peanutSlotLobeRadiusMm,
  peanutSlotsForSegment,
} from "./interconnect.js";
export type { PeanutSlotSite, PlateEdge } from "./interconnect.js";

export {
  INSERT_LIP_MM,
  INSERT_POCKET_DEPTH_DEFAULT_MM,
  INSERT_POCKET_OFFSET_DEFAULT_MM,
  INSERT_SOCKET_MM,
  TRACE_OFFSET_LEVELS,
  TRACE_OFFSET_STEP_MM,
  clampInsertHeightUnits,
  insertHeightFromPocketing,
  insertHeightUnits,
  insertPrintHeightMm,
  insertStackHeightMm,
  maxPocketDepthMm,
  pocketDepthFromProfile,
  traceOffsetLevelFromMm,
  traceOffsetMm,
} from "./insertHeight.js";
export type { InsertStackOptions, TraceOffsetLevel } from "./insertHeight.js";

export {
  FINGER_NOTCH_ARC_SEGMENTS,
  FINGER_NOTCH_DIAMETER_MM,
  FINGER_NOTCH_DIAMETER_MIN_MM,
  FINGER_NOTCH_DIAMETER_MAX_MM,
  FINGER_NOTCH_ABOVE_POCKET_MM,
  FINGER_NOTCH_LENGTH_DEFAULT_MM,
  FINGER_NOTCH_BOTTOM_RADIUS_MM,
  fingerNotchPoints,
  fingerNotchPolygon,
  fingerNotchDepthMm,
  fingerNotchLengthMm,
  fingerNotchDiameterMm,
  fingerNotchEndLocals,
  fingerNotchFromSegment,
  fingerNotchByMovingEnd,
  clampFingerNotchLengthMm,
  clampFingerNotchDiameterMm,
  isBuiltinShape,
} from "./shapes.js";
export type { FingerNotchEnd } from "./shapes.js";
