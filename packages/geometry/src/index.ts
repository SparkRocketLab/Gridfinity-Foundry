export type {
  EvaluationResult,
  GeometryKernel,
  MeshPreview,
} from "./types.js";

export { buildBaseplateMesh } from "./baseplate/buildBaseplateMesh.js";
export type { BaseplateMeshParams } from "./baseplate/buildBaseplateMesh.js";

export {
  BaseplateMeshKernel,
  evaluateDocumentMeshes,
} from "./baseplate/kernel.js";

export { WorkerGeometryKernel } from "./baseplate/workerKernel.js";

import { BaseplateMeshKernel } from "./baseplate/kernel.js";
import type { GeometryKernel } from "./types.js";

export function createGeometryKernel(): GeometryKernel {
  return new BaseplateMeshKernel();
}
