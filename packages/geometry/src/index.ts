export type {
  EvaluationResult,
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
} from "./baseplate/kernel.js";

export { WorkerGeometryKernel } from "./baseplate/workerKernel.js";

export { buildInsertMesh, pocketsFromDocument } from "./insert/buildInsertMesh.js";
export type { InsertMeshParams, PocketRegion } from "./insert/buildInsertMesh.js";
export { isOpenCascadeReady } from "./opencascade/runtime.js";

import { BaseplateMeshKernel } from "./baseplate/kernel.js";
import type { GeometryKernel } from "./types.js";

export function createGeometryKernel(): GeometryKernel {
  return new BaseplateMeshKernel();
}
