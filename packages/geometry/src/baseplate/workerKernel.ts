import type { StudioDocument } from "@gridfinity-studio/document";
import type { EvaluationResult, ExportPartsOptions, GeometryKernel } from "../types.js";
import { BaseplateMeshKernel, applyExportGeometry, withPeanutKeys } from "./kernel.js";

type WorkerResponse =
  | {
      id: number;
      ok: true;
      result: EvaluationResult;
    }
  | {
      id: number;
      ok: false;
      error: string;
    }
  | {
      id: number;
      progress: true;
      label: string;
      fraction: number;
    };

type PendingSlot = {
  resolve: (value: EvaluationResult) => void;
  reject: (reason: unknown) => void;
  onProgress?: (progress: { label: string; fraction: number }) => void;
};

export class EvaluationCancelledError extends Error {
  constructor() {
    super("Evaluation cancelled");
    this.name = "EvaluationCancelledError";
  }
}

export function isEvaluationCancelled(error: unknown): boolean {
  return error instanceof Error && error.name === "EvaluationCancelledError";
}

/**
 * Browser kernel that evaluates in a dedicated worker when available.
 * Falls back to the sync {@link BaseplateMeshKernel} (Node / tests).
 *
 * A new {@link evaluate} call drops any in-flight job so parameter changes
 * do not queue behind stale OpenCascade work.
 */
export class WorkerGeometryKernel implements GeometryKernel {
  private readonly fallback = new BaseplateMeshKernel();
  private readonly createWorker: (() => Worker) | null;
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, PendingSlot>();

  constructor(workerOrFactory?: Worker | (() => Worker)) {
    if (typeof workerOrFactory === "function") {
      this.createWorker = workerOrFactory;
      this.attach(workerOrFactory());
      return;
    }
    this.createWorker = null;
    if (workerOrFactory) {
      this.attach(workerOrFactory);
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
      if ("progress" in payload) {
        slot.onProgress?.(payload);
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

  private ensureWorker(): Worker | null {
    if (this.worker) {
      return this.worker;
    }
    if (!this.createWorker) {
      return null;
    }
    this.attach(this.createWorker());
    return this.worker;
  }

  cancel(): void {
    const hadWork = this.pending.size > 0;
    for (const slot of this.pending.values()) {
      slot.reject(new EvaluationCancelledError());
    }
    this.pending.clear();
    if (!hadWork) {
      return;
    }
    this.worker?.terminate();
    this.worker = null;
    if (this.createWorker) {
      this.attach(this.createWorker());
    }
  }

  async evaluate(document: StudioDocument): Promise<EvaluationResult> {
    this.cancel();
    if (!this.ensureWorker()) {
      return this.fallback.evaluate(document);
    }
    return this.request({ type: "evaluate", document });
  }

  async withExportParts(
    evaluation: EvaluationResult,
    options?: ExportPartsOptions,
  ): Promise<EvaluationResult> {
    if (!this.ensureWorker()) {
      return this.fallback.withExportParts(evaluation, options);
    }
    let next = evaluation;
    const needMesh = options?.mesh === true && Boolean(options.document);
    const needStep =
      options?.step === true &&
      Boolean(options.document) &&
      !evaluation.solids.some((solid) => solid.role === "baseplate-segment");
    if (needMesh || needStep) {
      options?.onProgress?.({
        label: needMesh
          ? "Tessellating the OpenCascade solid…"
          : "Writing the OpenCascade STEP solid…",
        fraction: 0.12,
      });
      const built = await this.request(
        {
          type: "exportSolids",
          document: options.document!,
          mesh: needMesh,
          step: needStep,
        },
        (progress) => {
          options?.onProgress?.({
            label: progress.label,
            fraction: 0.12 + progress.fraction * 0.7,
          });
        },
      );
      next = applyExportGeometry(evaluation, built);
    }
    if (!next.peanutKeyPlan?.count) {
      options?.onProgress?.({ label: "Packing the download…", fraction: 0.92 });
      return next;
    }
    if (next.meshPreview.some((mesh) => mesh.role === "peanut")) {
      return next;
    }
    options?.onProgress?.({
      label: "Adding peanut connectors…",
      fraction: 0.86,
    });
    const prototype = await this.request({ type: "peanuts" });
    const mesh = prototype.meshPreview[0];
    if (!mesh || !mesh.normals || !mesh.indices) {
      return this.fallback.withExportParts(next, options);
    }
    const packed = withPeanutKeys(next, {
      mesh: {
        positions: mesh.positions,
        normals: mesh.normals,
        indices: mesh.indices,
      },
      step: prototype.solids[0]?.step,
    });
    options?.onProgress?.({ label: "Packing the download…", fraction: 0.94 });
    return packed;
  }

  private request(
    payload:
      | { type: "evaluate"; document: StudioDocument }
      | { type: "peanuts" }
      | { type: "exportSolids"; document: StudioDocument; mesh?: boolean; step?: boolean },
    onProgress?: (progress: { label: string; fraction: number }) => void,
  ): Promise<EvaluationResult> {
    const worker = this.worker;
    if (!worker) {
      throw new Error("Geometry worker is not available");
    }
    const id = this.nextId;
    this.nextId += 1;
    return new Promise<EvaluationResult>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onProgress });
      worker.postMessage({ id, ...payload });
    });
  }

  dispose(): void {
    this.cancel();
    this.worker?.terminate();
    this.worker = null;
  }
}
