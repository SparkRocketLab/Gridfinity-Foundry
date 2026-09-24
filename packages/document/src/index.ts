export {
  BIN_FRONT_SIDES,
  BIN_LABEL_STYLES,
  BIN_STYLES,
  DOCUMENT_SCHEMA_VERSION,
  LIP_DESIGNS,
  MESH_CUTOUT_MODES,
  MESH_LAYOUT_FACES,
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
  MeshBoundsMm,
  MeshCutoutMode,
  MeshLayoutFace,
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
  closestPointOnSegment,
  invertTransform2D,
  nearestClosedEdge,
  polygonBounds,
  signedArea,
  transformPolygon,
} from "./transform2d.js";
export {
  insertPointOnNearestEdge,
  insertPointOnNearestOutline,
  removeOutlinePoint,
} from "./outlineEdit.js";
export {
  offsetPolygon,
  pointInPolygon,
  polygonSelfIntersects,
  polygonsOverlap,
} from "./offsetPolygon.js";
export {
  findLayoutBoundsIssues,
  findLayoutOutlineIssues,
  findToolOutlineIssues,
  findTraceOutlineIssues,
  toolOutlineBounds,
  worldOffsetRings,
} from "./outlineIssues.js";
export type { ToolOutlineIssue } from "./outlineIssues.js";
export {
  calibrationForTool,
  imagePointToWorldMm,
  migratePhotoToolsToImageSpace,
  photoToolToImageSpace,
  toolInWorldSpace,
  toolOutlinesInWorld,
  worldPointToImage,
} from "./calibrationSpace.js";

export { isValidDocument, validateDocument } from "./validate.js";
export { migrateDocument } from "./migrate.js";
export type { Migration } from "./migrate.js";
