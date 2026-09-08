import type { StudioDocument } from "@gridfinity-studio/document";
import { evaluateDocumentMeshes } from "@gridfinity-studio/geometry";

export type WorkerRequest = {
  id: number;
  document: StudioDocument;
};

export type WorkerResponse =
  | {
      id: number;
      ok: true;
      result: ReturnType<typeof evaluateDocumentMeshes>;
    }
  | {
      id: number;
      ok: false;
      error: string;
    };

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, document } = event.data;
  try {
    const result = evaluateDocumentMeshes(document);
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
};
