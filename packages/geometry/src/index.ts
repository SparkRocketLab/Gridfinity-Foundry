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
  evaluateDocumentMeshes,
  exportDocumentSolids,
  applyExportGeometry,
  withPeanutKeys,
  buildPeanutExportPrototype,
} from "./baseplate/kernel.js";

export { WorkerGeometryKernel, isEvaluationCancelled } from "./baseplate/workerKernel.js";

export { buildInsertMesh, pocketsFromDocument } from "./insert/buildInsertMesh.js";
export type { InsertMeshParams, PocketRegion, TopTextLabelRegion } from "./insert/buildInsertMesh.js";
export {
  ALL_LIP_SIDES,
  lipSidesForSegment,
} from "./insert/lipSides.js";
export type { LipSides } from "./insert/lipSides.js";
export { isOpenCascadeReady } from "./opencascade/runtime.js";

import { BaseplateMeshKernel } from "./baseplate/kernel.js";
import type { GeometryKernel } from "./types.js";

export function createGeometryKernel(): GeometryKernel {
  return new BaseplateMeshKernel();
}
