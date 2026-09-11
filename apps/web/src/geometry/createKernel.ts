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
    return new WorkerGeometryKernel(() => new EvaluateWorker());
  } catch {
    return new BaseplateMeshKernel();
  }
}

export type { EvaluationResult, GeometryKernel, StudioDocument };
