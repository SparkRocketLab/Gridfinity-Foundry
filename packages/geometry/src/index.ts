export type {
  EvaluationResult,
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
  evaluateDocument,
  exportDocumentSolids,
  buildPeanutExportPrototype,
} from "./baseplate/kernel.js";

export { WorkerGeometryKernel, isEvaluationCancelled } from "./baseplate/workerKernel.js";

export { buildInsertMesh } from "./insert/buildInsertMesh.js";
export type { InsertMeshParams, PocketRegion, TopTextLabelRegion } from "./insert/buildInsertMesh.js";
export { lipSidesForSegment } from "./insert/lipSides.js";
export type { LipSides } from "./insert/lipSides.js";
export { isOpenCascadeReady } from "./opencascade/runtime.js";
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
