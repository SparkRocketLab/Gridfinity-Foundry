import type { StudioDocument } from "@gridfinity-studio/document";
import {
  BaseplateMeshKernel,
  WorkerGeometryKernel,
  type EvaluationResult,
  type GeometryKernel,
} from "@gridfinity-studio/geometry";
import BaseplateWorker from "./baseplate.worker?worker";

export function createStudioGeometryKernel(): GeometryKernel {
  try {
    const worker = new BaseplateWorker();
    return new WorkerGeometryKernel(worker);
  } catch {
    return new BaseplateMeshKernel();
  }
}

export type { EvaluationResult, GeometryKernel, StudioDocument };
