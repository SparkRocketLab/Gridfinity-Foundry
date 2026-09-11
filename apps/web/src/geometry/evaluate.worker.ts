import type { StudioDocument } from "@gridfinity-studio/document";
import { setOC } from "replicad";
import opencascade from "replicad-opencascadejs";
import wasmUrl from "replicad-opencascadejs/wasm?url";
import { evaluateDocument, type EvaluationResult } from "@gridfinity-studio/geometry";

export type WorkerRequest = {
  id: number;
  document: StudioDocument;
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
    };

let ocStarted: Promise<void> | null = null;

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

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, document } = event.data;
  void (async () => {
    try {
      try {
        await ensureOpenCascade();
      } catch {
        ocStarted = null;
      }
      const result = await evaluateDocument(document);
      const response: WorkerResponse = { id, ok: true, result };
      self.postMessage(response);
    } catch (error) {
      const response: WorkerResponse = {
        id,
        ok: false,
        error: error instanceof Error ? error.message : "Worker evaluation failed",
      };
      self.postMessage(response);
    }
  })();
};
