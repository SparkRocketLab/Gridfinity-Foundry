import type { StudioDocument } from "@gridfinity-studio/document";
import type { EvaluationResult, GeometryKernel } from "../types.js";
import { BaseplateMeshKernel } from "./kernel.js";

type WorkerResponse = {
  id: number;
  ok: true;
  result: EvaluationResult;
} | {
  id: number;
  ok: false;
  error: string;
};

/**
 * Browser kernel that evaluates in a dedicated worker when available.
 * Falls back to the sync {@link BaseplateMeshKernel} (Node / tests).
 */
export class WorkerGeometryKernel implements GeometryKernel {
  private readonly fallback = new BaseplateMeshKernel();
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly pending = new Map<
    number,
    {
      resolve: (value: EvaluationResult) => void;
      reject: (reason: unknown) => void;
    }
  >();

  constructor(worker?: Worker) {
    if (worker) {
      this.attach(worker);
    }
  }

  private attach(worker: Worker): void {
    this.worker = worker;
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const payload = event.data;
      const slot = this.pending.get(payload.id);
      if (!slot) {
        return;
      }
      this.pending.delete(payload.id);
      if (payload.ok) {
        slot.resolve(payload.result);
      } else {
        slot.reject(new Error(payload.error));
      }
    };
  }

  async evaluate(document: StudioDocument): Promise<EvaluationResult> {
    if (!this.worker) {
      return this.fallback.evaluate(document);
    }
    const id = this.nextId;
    this.nextId += 1;
    return new Promise<EvaluationResult>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker?.postMessage({ id, document });
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.pending.clear();
  }
}
