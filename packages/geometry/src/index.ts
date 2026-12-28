export type {
  CadAssetBytes,
  EvaluationResult,
  EvaluateOptions,
  ExportPartsOptions,
  ExportProgress,
  GeometryKernel,
  MeshPreview,
  SolidPreview,
} from "./types.js";

export { buildBaseplateMesh } from "./baseplate/buildBaseplateMesh.js";
export type { BaseplateMeshParams } from "./baseplate/buildBaseplateMesh.js";

export {
  BaseplateMeshKernel,
  applyExportGeometry,
  evaluateDocument,
  exportDocumentSolids,
  buildPeanutExportPrototype,
} from "./baseplate/kernel.js";

export { WorkerGeometryKernel, isEvaluationCancelled } from "./baseplate/workerKernel.js";

export { buildInsertMesh, meshPocketsFromDocument, pocketsFromDocument } from "./insert/buildInsertMesh.js";
export {
  isToolPocketFloor,
  meshMaxZ,
  triangleNormal,
} from "./insert/pocketFloors.js";
export type { InsertMeshParams, PocketRegion, TopTextLabelRegion } from "./insert/buildInsertMesh.js";
export { lipSidesForSegment } from "./insert/lipSides.js";
export { intersectRings } from "./insert/polygonBoolean.js";
export type { LipSides } from "./insert/lipSides.js";
export { ensureTopTextFont } from "./insert/topTextFont.js";
export { isOpenCascadeReady } from "./opencascade/runtime.js";
export { isManifoldReady } from "./opencascade/manifoldRuntime.js";
export {
  boxSolidFromBounds,
  cadBoundsMm,
  expandSolidByAabbScale,
  formatCadError,
  importCadSolid,
  interleavedTrianglePositions,
  measureAndTessellateCad,
  measureCadBounds,
  offsetSolid,
  offsetSolidDetailed,
} from "./opencascade/importCad.js";
export type {
  CadBoundsMm,
  CadImportKind,
  CadMeasureMesh,
  OffsetSolidMethod,
  OffsetSolidResult,
} from "./opencascade/importCad.js";
export {
  buildMeshCutters,
  cutBinWithBrepMeshes,
  cutSolidWithZSweep,
  documentHasMeshTools,
  placeMeshCutter,
} from "./insert/meshCutters.js";
export {
  cutBinWithStlMeshes,
  cutMeshWithZSweep,
  documentHasManifoldMeshTools,
  documentHasStlMeshTools,
  extrudeMeshCutterAlongZ,
  meshShapeFromStepSolid,
  meshShapeFromStepSolidDetailed,
  expandMeshShapeDetailed,
  MESH_CUT_Z_SWEEP_STEP_MM,
} from "./insert/meshBooleanCavity.js";
export {
  buildVoxelSolidFromMesh,
  extractOuterShellMeshData,
  floodFillSolidFromSurface,
  isLikelyHollowMesh,
  solidifyMeshShape,
} from "./insert/solidifyMesh.js";
export {
  formatSolidifyError,
  solidifyStlForPreview,
} from "./insert/solidifyStlPreview.js";
export type {
  SolidifyStlBounds,
  SolidifyStlResult,
} from "./insert/solidifyStlPreview.js";
export {
  LABEL_PLATE_EMBOSS_MM,
  LABEL_PLATE_TEXT_MIN_MM,
  buildLabelPlateMesh,
  ensureLabelPlateFont,
  layoutLabelPlateText,
} from "./labels/buildLabelPlateMesh.js";
export type {
  LabelPlateContent,
  LabelPlateQrMatrix,
  LabelPlateTextLayout,
  LabelPlateTextLine,
} from "./labels/buildLabelPlateMesh.js";
