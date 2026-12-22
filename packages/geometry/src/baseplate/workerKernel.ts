import type { StudioDocument } from "@gridfinity-studio/document";
import type {
  CadAssetBytes,
  EvaluationResult,
  EvaluateOptions,
  ExportPartsOptions,
  GeometryKernel,
} from "../types.js";
import type { SolidifyStlResult } from "../insert/solidifyStlPreview.js";
import { documentHasStlMeshTools } from "../insert/meshBooleanCavity.js";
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
    }
  | {
      id: number;
      ok: true;
      bounds: {
        sizeX: number;
        sizeY: number;
        sizeZ: number;
        min: { x: number; y: number; z: number };
        max: { x: number; y: number; z: number };
        center: { x: number; y: number; z: number };
      };
      trianglePositions?: Float32Array;
    }
  | {
      id: number;
      ok: true;
      solidify: SolidifyStlResult;
    };

type PendingSlot = {
  resolve: (value: EvaluationResult) => void;
  reject: (reason: unknown) => void;
  onProgress?: (progress: { label: string; fraction: number }) => void;
  resolveBounds?: (value: WorkerResponse & { ok: true; bounds: unknown }) => void;
  resolveSolidify?: (value: SolidifyStlResult) => void;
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

function transferableAssetBytes(
  assetBytes: CadAssetBytes | undefined,
  sentAssets: Map<string, ArrayBuffer>,
): {
  bytes: CadAssetBytes | undefined;
  cachedAssetKeys: string[];
  transfer: Transferable[];
} {
  if (!assetBytes) {
    return { bytes: undefined, cachedAssetKeys: [], transfer: [] };
  }
  const bytes: CadAssetBytes = {};
  const cachedAssetKeys: string[] = [];
  const transfer: Transferable[] = [];
  for (const [key, buffer] of Object.entries(assetBytes)) {
    if (sentAssets.get(key) === buffer) {
      cachedAssetKeys.push(key);
      continue;
    }
    // Clone so the main thread keeps its copy when transferring.
    const copy = buffer.slice(0);
    bytes[key] = copy;
    transfer.push(copy);
    sentAssets.set(key, buffer);
  }
  return {
    bytes: Object.keys(bytes).length > 0 ? bytes : undefined,
    cachedAssetKeys,
    transfer,
  };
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
  private sentAssets = new Map<string, ArrayBuffer>();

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
    this.sentAssets = new Map();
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
      if ("bounds" in payload && payload.ok) {
        slot.resolveBounds?.(payload);
        return;
      }
      if ("solidify" in payload && payload.ok) {
        slot.resolveSolidify?.(payload.solidify);
        return;
      }
      if (payload.ok && "result" in payload) {
        slot.resolve(payload.result);
      } else if (!payload.ok) {
        slot.reject(new Error(payload.error));
      }
    };
    worker.onerror = (event: ErrorEvent) => {
      const message = event.message || "Geometry worker crashed";
      for (const slot of this.pending.values()) {
        slot.reject(new Error(message));
      }
      this.pending.clear();
      worker.terminate();
      if (this.worker === worker) {
        this.worker = null;
      }
      if (this.createWorker) {
        this.attach(this.createWorker());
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
    for (const slot of this.pending.values()) {
      slot.reject(new EvaluationCancelledError());
    }
    this.pending.clear();
  }

  async evaluate(
    document: StudioDocument,
    options?: EvaluateOptions,
  ): Promise<EvaluationResult> {
    this.cancel();
    if (!this.ensureWorker()) {
      return this.fallback.evaluate(document, options);
    }
    return this.request(
      {
        type: "evaluate",
        document,
        assetBytes: options?.assetBytes,
        skipStep: options?.skipStep === true,
      },
      options?.onProgress
        ? (progress) => {
            options.onProgress?.({
              label: progress.label,
              fraction: progress.fraction,
            });
          }
        : undefined,
      options?.assetBytes,
    );
  }

  async measureCad(
    bytes: ArrayBuffer,
    kind: "stl" | "step",
  ): Promise<{
    sizeX: number;
    sizeY: number;
    sizeZ: number;
    trianglePositions?: Float32Array;
  }> {
    if (!this.ensureWorker()) {
      throw new Error("Geometry worker is required to measure CAD bounds");
    }
    const worker = this.worker!;
    const id = this.nextId;
    this.nextId += 1;
    const copy = bytes.slice(0);
    return new Promise((resolve, reject) => {
      this.pending.set(id, {
        resolve: () => undefined,
        reject,
        resolveBounds: (payload) => {
          const msg = payload as {
            bounds: { sizeX: number; sizeY: number; sizeZ: number };
            trianglePositions?: Float32Array;
          };
          resolve({
            sizeX: msg.bounds.sizeX,
            sizeY: msg.bounds.sizeY,
            sizeZ: msg.bounds.sizeZ,
            trianglePositions: msg.trianglePositions,
          });
        },
      });
      worker.postMessage({ id, type: "measureCad", kind, bytes: copy }, [copy]);
    });
  }

  async solidifyStl(
    bytes: ArrayBuffer,
    onProgress?: (progress: { label: string; fraction: number }) => void,
  ): Promise<SolidifyStlResult> {
    if (!this.ensureWorker()) {
      throw new Error("Geometry worker is required to solidify STL meshes");
    }
    const worker = this.worker!;
    const id = this.nextId;
    this.nextId += 1;
    const copy = bytes.slice(0);
    return new Promise((resolve, reject) => {
      this.pending.set(id, {
        resolve: () => undefined,
        reject,
        onProgress,
        resolveSolidify: resolve,
      });
      worker.postMessage({ id, type: "solidifyStl", bytes: copy }, [copy]);
    });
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
    const document = options?.document;
    const missingPlateSolids =
      Boolean(document?.features.some((feature) => feature.kind === "baseplate")) &&
      !evaluation.solids.some((solid) => solid.role === "baseplate-segment");
    const missingInsertSolids =
      Boolean(document?.features.some((feature) => feature.kind === "binShell")) &&
      !(document ? documentHasStlMeshTools(document) : false) &&
      !evaluation.solids.some(
        (solid) => solid.role === "bin" || solid.role === "insert",
      );
    const needStep =
      options?.step === true &&
      Boolean(document) &&
      (missingPlateSolids || missingInsertSolids);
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
          document: document!,
          mesh: needMesh,
          step: needStep,
          assetBytes: options.assetBytes,
        },
        (progress) => {
          options?.onProgress?.({
            label: progress.label,
            fraction: 0.12 + progress.fraction * 0.7,
          });
        },
        options?.assetBytes,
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
      | {
          type: "evaluate";
          document: StudioDocument;
          assetBytes?: CadAssetBytes;
          skipStep?: boolean;
        }
      | { type: "peanuts" }
      | {
          type: "exportSolids";
          document: StudioDocument;
          mesh?: boolean;
          step?: boolean;
          assetBytes?: CadAssetBytes;
        },
    onProgress?: (progress: { label: string; fraction: number }) => void,
    assetBytes?: CadAssetBytes,
  ): Promise<EvaluationResult> {
    const worker = this.worker;
    if (!worker) {
      throw new Error("Geometry worker is not available");
    }
    const id = this.nextId;
    this.nextId += 1;
    const { bytes, cachedAssetKeys, transfer } = transferableAssetBytes(
      assetBytes,
      this.sentAssets,
    );
    const message = { id, ...payload, assetBytes: bytes, cachedAssetKeys };
    return new Promise<EvaluationResult>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onProgress });
      worker.postMessage(message, transfer);
    });
  }

  dispose(): void {
    this.cancel();
    this.worker?.terminate();
    this.worker = null;
    this.sentAssets = new Map();
  }
}
