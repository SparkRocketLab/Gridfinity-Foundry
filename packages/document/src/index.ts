export { DOCUMENT_SCHEMA_VERSION } from "./types.js";
export type {
  Arrangement,
  ArrangementPlacement,
  AssetRef,
  Calibration,
  DepthProfile,
  DocumentDiagnostic,
  Feature,
  GridfinityProfile,
  Measurement,
  Polygon,
  ProjectMeta,
  StudioDocument,
  Tool,
  Transform2D,
  Vec2,
} from "./types.js";

export {
  DEFAULT_GRIDFINITY_PROFILE,
  createEmptyDocument,
  identityTransform2D,
} from "./create.js";
export type { CreateDocumentOptions } from "./create.js";

export { isValidDocument, validateDocument } from "./validate.js";
export { migrateDocument, migrations } from "./migrate.js";
export type { Migration } from "./migrate.js";
