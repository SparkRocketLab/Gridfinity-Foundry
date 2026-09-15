export {
  BIN_FRONT_SIDES,
  BIN_LABEL_STYLES,
  BIN_STYLES,
  DOCUMENT_SCHEMA_VERSION,
  LIP_DESIGNS,
} from "./types.js";
export type {
  Arrangement,
  ArrangementPlacement,
  AssetRef,
  BinFrontSide,
  BinLabelStyle,
  BinStyle,
  Calibration,
  DepthProfile,
  DocumentDiagnostic,
  Feature,
  GridfinityProfile,
  LipDesign,
  Measurement,
  Polygon,
  ProjectMeta,
  StudioDocument,
  Tool,
  Transform2D,
  BuiltinShapeKind,
  TopTextLabel,
  Vec2,
} from "./types.js";

export {
  DEFAULT_GRIDFINITY_PROFILE,
  createEmptyDocument,
  createEntityId,
  identityTransform2D,
} from "./create.js";
export type { CreateDocumentOptions } from "./create.js";

export {
  applyTransform2D,
  calibrationForTool,
  closestPointOnSegment,
  imagePointToWorldMm,
  insertPointOnNearestEdge,
  insertPointOnNearestOutline,
  invertTransform2D,
  migratePhotoToolsToImageSpace,
  nearestClosedEdge,
  offsetPolygon,
  photoToolToImageSpace,
  pointInPolygon,
  polygonBounds,
  polygonSelfIntersects,
  polygonsOverlap,
  findToolOutlineIssues,
  findTraceOutlineIssues,
  findLayoutOutlineIssues,
  findLayoutBoundsIssues,
  worldOffsetRings,
  removeOutlinePoint,
  signedArea,
  toolInWorldSpace,
  toolOutlineBounds,
  toolOutlinesInWorld,
  transformPolygon,
  worldPointToImage,
} from "./transform2d.js";
export type { ToolOutlineIssue } from "./transform2d.js";

export { isValidDocument, validateDocument } from "./validate.js";
export { migrateDocument, migrations } from "./migrate.js";
export type { Migration } from "./migrate.js";
