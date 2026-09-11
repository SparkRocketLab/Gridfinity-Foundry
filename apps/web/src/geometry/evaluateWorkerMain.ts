import type { StudioDocument } from "@gridfinity-studio/document";
import { setOC } from "replicad";
import opencascade from "replicad-opencascadejs";
import wasmUrl from "replicad-opencascadejs/wasm?url";
import {
  buildPeanutExportPrototype,
  evaluateDocument,
  exportDocumentSolids,
  type EvaluationResult,
} from "@gridfinity-studio/geometry";

export type WorkerRequest =
  | {
      id: number;
      type?: "evaluate";
      document: StudioDocument;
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
    };

type EvaluateRequest = Extract<WorkerRequest, { type?: "evaluate" }> & {
  document: StudioDocument;
};

let ocStarted: Promise<void> | null = null;
let latestEvaluate: EvaluateRequest | null = null;
const auxQueue: WorkerRequest[] = [];
let loopActive = false;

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

function isEvaluate(request: WorkerRequest): request is EvaluateRequest {
  return request.type === "evaluate" || request.type === undefined;
}

function documentHasInserts(document: StudioDocument): boolean {
  return document.features.some((feature) => feature.kind === "binShell");
}

function needsOpenCascade(request: WorkerRequest): boolean {
  if (request.type === "peanuts" || request.type === "exportSolids") {
    return true;
  }
  return isEvaluate(request) && documentHasInserts(request.document);
}

async function runJob(request: WorkerRequest): Promise<EvaluationResult> {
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
  const result = await evaluateDocument(request.document);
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
        if (needsOpenCascade(request)) {
          try {
            await ensureOpenCascade();
          } catch {
            ocStarted = null;
          }
        }
        if (droppable && latestEvaluate) {
          continue;
        }
        const result = await runJob(request);
        if (droppable && latestEvaluate) {
          continue;
        }
        const response: WorkerResponse = { id: request.id, ok: true, result };
        self.postMessage(response);
      } catch (error) {
        if (droppable && latestEvaluate) {
          continue;
        }
        const response: WorkerResponse = {
          id: request.id,
          ok: false,
          error: error instanceof Error ? error.message : "Worker evaluation failed",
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
