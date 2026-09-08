import type { StudioDocument } from "@gridfinity-studio/document";
import {
  BaseplateMeshKernel,
  WorkerGeometryKernel,
  type EvaluationResult,
  type GeometryKernel,
} from "@gridfinity-studio/geometry";
import EvaluateWorker from "./evaluate.worker?worker";

export function createStudioGeometryKernel(): GeometryKernel {
  try {
    const worker = new EvaluateWorker();
    return new WorkerGeometryKernel(worker);
  } catch {
    return new BaseplateMeshKernel();
  }
}

export type { EvaluationResult, GeometryKernel, StudioDocument };
