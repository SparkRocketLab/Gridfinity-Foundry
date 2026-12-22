import type { StudioDocument } from "@gridfinity-studio/document";
import { setManifold, setOC } from "replicad";
import opencascade from "replicad-opencascadejs";
import wasmUrl from "replicad-opencascadejs/wasm?url";
import Module from "manifold-3d";
import manifoldWasmUrl from "manifold-3d/manifold.wasm?url";
import {
  buildPeanutExportPrototype,
  documentHasStlMeshTools,
  evaluateDocument,
  exportDocumentSolids,
  measureAndTessellateCad,
  measureCadBounds,
  solidifyStlForPreview,
  type CadAssetBytes,
  type EvaluationResult,
  type SolidifyStlResult,
} from "@gridfinity-studio/geometry";

/** Bump when mesh-cutout cutter pipeline changes so Vite reloads the worker. */
void "mesh-cutout-step-hull-zsweep-v20";

export type WorkerRequest =
  | {
      id: number;
      type?: "evaluate";
      document: StudioDocument;
      assetBytes?: CadAssetBytes;
      cachedAssetKeys?: string[];
      skipStep?: boolean;
    }
  | {
      id: number;
      type: "peanuts";
    }
  | {
      id: number;
      type: "exportSolids";
      document: StudioDocument;
      mesh?: boolean;
      step?: boolean;
      assetBytes?: CadAssetBytes;
      cachedAssetKeys?: string[];
    }
  | {
      id: number;
      type: "measureCad";
      kind: "stl" | "step";
      bytes: ArrayBuffer;
    }
  | {
      id: number;
      type: "solidifyStl";
      bytes: ArrayBuffer;
    };

export type WorkerResponse =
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

type EvaluateRequest = Extract<WorkerRequest, { type?: "evaluate" }> & {
  document: StudioDocument;
};

let ocStarted: Promise<void> | null = null;
let manifoldStarted: Promise<void> | null = null;
let latestEvaluate: EvaluateRequest | null = null;
const auxQueue: WorkerRequest[] = [];
let loopActive = false;
const assetCache = new Map<string, ArrayBuffer>();

function resolveAssetBytes(
  assetBytes: CadAssetBytes | undefined,
  cachedAssetKeys: string[] | undefined,
): CadAssetBytes | undefined {
  if (assetBytes) {
    for (const [key, bytes] of Object.entries(assetBytes)) {
      assetCache.set(key, bytes);
    }
  }
  if (!assetBytes && (!cachedAssetKeys || cachedAssetKeys.length === 0)) {
    return assetBytes;
  }
  const resolved: CadAssetBytes = { ...(assetBytes ?? {}) };
  for (const key of cachedAssetKeys ?? []) {
    const cached = assetCache.get(key);
    if (cached) {
      resolved[key] = cached;
    }
  }
  for (const key of [...assetCache.keys()]) {
    if (!(key in resolved)) {
      assetCache.delete(key);
    }
  }
  return Object.keys(resolved).length > 0 ? resolved : undefined;
}

function evaluationTransferList(result: EvaluationResult): Transferable[] {
  const buffers = new Set<ArrayBuffer>();
  const add = (view: ArrayBufferView | undefined) => {
    if (view?.buffer instanceof ArrayBuffer) {
      buffers.add(view.buffer);
    }
  };
  for (const mesh of result.meshPreview) {
    add(mesh.positions);
    add(mesh.normals);
    add(mesh.indices);
  }
  for (const solid of result.solids) {
    add(solid.step);
  }
  return [...buffers];
}

function ensureOpenCascade(): Promise<void> {
  if (!ocStarted) {
    ocStarted = opencascade({
      locateFile: () => wasmUrl,
    }).then((oc) => {
      setOC(oc);
    });
  }
  return ocStarted;
}

function ensureManifold(): Promise<void> {
  if (!manifoldStarted) {
    manifoldStarted = Module({
      locateFile: () => manifoldWasmUrl,
    }).then((manifold) => {
      setManifold(manifold);
    });
  }
  return manifoldStarted;
}

function isEvaluate(request: WorkerRequest): request is EvaluateRequest {
  return request.type === "evaluate" || request.type === undefined;
}

function documentHasInserts(document: StudioDocument): boolean {
  return document.features.some((feature) => feature.kind === "binShell");
}

function documentHasStlAssets(document: StudioDocument): boolean {
  return document.assets.some((asset) => asset.kind === "stl");
}

function needsOpenCascade(request: WorkerRequest): boolean {
  if (
    request.type === "peanuts" ||
    request.type === "exportSolids" ||
    request.type === "measureCad" ||
    request.type === "solidifyStl"
  ) {
    return true;
  }
  return isEvaluate(request) && documentHasInserts(request.document);
}

function needsManifold(request: WorkerRequest): boolean {
  if (request.type === "solidifyStl") {
    return true;
  }
  if (!isEvaluate(request) && request.type !== "exportSolids") {
    return false;
  }
  const document =
    request.type === "exportSolids" || isEvaluate(request)
      ? request.document
      : null;
  if (!document) {
    return false;
  }
  // STL/STEP 3D mesh-cutout tools use Manifold (+ fused Z-sweep).
  return (
    documentHasStlAssets(document) || documentHasStlMeshTools(document)
  );
}

async function runJob(request: WorkerRequest): Promise<EvaluationResult | null> {
  if (request.type === "measureCad") {
    if (request.kind === "step") {
      const { bounds, trianglePositions } = await measureAndTessellateCad(
        request.bytes,
        request.kind,
      );
      const response: WorkerResponse = {
        id: request.id,
        ok: true,
        bounds,
        trianglePositions,
      };
      const transfer: Transferable[] = [];
      if (trianglePositions.buffer instanceof ArrayBuffer) {
        transfer.push(trianglePositions.buffer);
      }
      self.postMessage(response, { transfer });
      return null;
    }
    const bounds = await measureCadBounds(request.bytes, request.kind);
    const response: WorkerResponse = {
      id: request.id,
      ok: true,
      bounds,
    };
    self.postMessage(response);
    return null;
  }
  if (request.type === "solidifyStl") {
    const solidify = await solidifyStlForPreview(request.bytes, (progress) => {
      const response: WorkerResponse = {
        id: request.id,
        progress: true,
        label: progress.label,
        fraction: progress.fraction,
      };
      self.postMessage(response);
    });
    const response: WorkerResponse = {
      id: request.id,
      ok: true,
      solidify,
    };
    const transfer: Transferable[] = [
      solidify.positions.buffer,
      solidify.indices.buffer,
      solidify.normals.buffer,
      solidify.stlBytes,
    ].filter((buf): buf is ArrayBuffer => buf instanceof ArrayBuffer);
    self.postMessage(response, { transfer });
    return null;
  }
  if (request.type === "peanuts") {
    const peanut = await buildPeanutExportPrototype();
    return {
      solids: peanut.step
        ? [{ id: "peanut", label: "peanut", role: "peanut", step: peanut.step }]
        : [],
      curves: [],
      diagnostics: [],
      meshPreview: [
        {
          positions: peanut.mesh.positions,
          normals: peanut.mesh.normals,
          indices: peanut.mesh.indices,
          id: "peanut",
          label: "peanut",
          role: "peanut",
        },
      ],
    };
  }
  if (request.type === "exportSolids") {
    return exportDocumentSolids(request.document, {
      mesh: request.mesh === true,
      step: request.step === true,
      assetBytes: resolveAssetBytes(request.assetBytes, request.cachedAssetKeys),
      onProgress: (progress) => {
        const response: WorkerResponse = {
          id: request.id,
          progress: true,
          label: progress.label,
          fraction: progress.fraction,
        };
        self.postMessage(response);
      },
    });
  }
  const result = await evaluateDocument(request.document, {
    assetBytes: resolveAssetBytes(request.assetBytes, request.cachedAssetKeys),
    skipStep: request.skipStep === true,
    onProgress: (progress) => {
      const response: WorkerResponse = {
        id: request.id,
        progress: true,
        label: progress.label,
        fraction: progress.fraction,
      };
      self.postMessage(response);
    },
  });
  if (!ocStarted && isEvaluate(request) && !documentHasInserts(request.document)) {
    void ensureOpenCascade().catch(() => {
      ocStarted = null;
    });
  }
  return result;
}

function takeNext(): WorkerRequest | null {
  const aux = auxQueue.shift();
  if (aux) {
    return aux;
  }
  const evaluate = latestEvaluate;
  latestEvaluate = null;
  return evaluate;
}

async function runLatest(): Promise<void> {
  if (loopActive) {
    return;
  }
  loopActive = true;
  try {
    while (latestEvaluate || auxQueue.length) {
      const request = takeNext();
      if (!request) {
        break;
      }
      const droppable = isEvaluate(request);
      try {
        if (needsManifold(request)) {
          try {
            if (isEvaluate(request)) {
              const loading: WorkerResponse = {
                id: request.id,
                progress: true,
                label: "Loading Manifold…",
                fraction: 0.04,
              };
              self.postMessage(loading);
            }
            await ensureManifold();
          } catch {
            manifoldStarted = null;
          }
        }
        if (needsOpenCascade(request)) {
          try {
            if (isEvaluate(request)) {
              const loading: WorkerResponse = {
                id: request.id,
                progress: true,
                label: "Loading OpenCascade…",
                fraction: 0.06,
              };
              self.postMessage(loading);
            }
            await ensureOpenCascade();
          } catch {
            ocStarted = null;
          }
        }
        if (droppable && latestEvaluate) {
          continue;
        }
        const result = await runJob(request);
        if (result === null) {
          continue;
        }
        if (droppable && latestEvaluate) {
          continue;
        }
        const response: WorkerResponse = { id: request.id, ok: true, result };
        self.postMessage(response, { transfer: evaluationTransferList(result) });
      } catch (error) {
        if (droppable && latestEvaluate) {
          continue;
        }
        const message =
          error instanceof Error && error.message
            ? error.message
            : typeof error === "string" && error.trim()
              ? error
              : `Worker evaluation failed (${String(error)})`;
        const response: WorkerResponse = {
          id: request.id,
          ok: false,
          error: message,
        };
        self.postMessage(response);
      }
    }
  } finally {
    loopActive = false;
    if (latestEvaluate || auxQueue.length) {
      void runLatest();
    }
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  if (isEvaluate(request)) {
    latestEvaluate = request;
  } else {
    auxQueue.push(request);
  }
  void runLatest();
};
