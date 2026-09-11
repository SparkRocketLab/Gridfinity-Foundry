import { describe, expect, it } from "vitest";
import { createEmptyDocument } from "@gridfinity-studio/document";
import { buildBaseplateFeature } from "@gridfinity-studio/gridfinity";
import {
  EvaluationCancelledError,
  WorkerGeometryKernel,
} from "./workerKernel.js";

type FakeWorker = {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  posted: unknown[];
  terminated: boolean;
  postMessage: (data: unknown) => void;
  terminate: () => void;
};

function createFakeWorker(): FakeWorker {
  return {
    onmessage: null,
    posted: [],
    terminated: false,
    postMessage(data: unknown) {
      this.posted.push(data);
    },
    terminate() {
      this.terminated = true;
    },
  };
}

function sampleDocument() {
  const doc = createEmptyDocument();
  doc.features.push(buildBaseplateFeature({ unitsX: 2, unitsY: 2 }));
  return doc;
}

describe("WorkerGeometryKernel", () => {
  it("replaces an in-flight evaluate instead of queueing it", async () => {
    const workers: FakeWorker[] = [];
    const kernel = new WorkerGeometryKernel(() => {
      const worker = createFakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const doc = sampleDocument();

    const first = kernel.evaluate(doc);
    expect(workers).toHaveLength(1);
    expect(workers[0]!.posted).toHaveLength(1);

    const second = kernel.evaluate(doc);
    await expect(first).rejects.toBeInstanceOf(EvaluationCancelledError);
    expect(workers[0]!.terminated).toBe(true);
    expect(workers).toHaveLength(2);
    expect(workers[1]!.posted).toHaveLength(1);

    kernel.dispose();
    await expect(second).rejects.toBeInstanceOf(EvaluationCancelledError);
  });

  it("does not restart an idle worker on cancel", () => {
    const workers: FakeWorker[] = [];
    const kernel = new WorkerGeometryKernel(() => {
      const worker = createFakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    expect(workers).toHaveLength(1);
    kernel.cancel();
    expect(workers).toHaveLength(1);
    expect(workers[0]!.terminated).toBe(false);
    kernel.dispose();
  });

  it("requests a peanut prototype without restarting the worker", async () => {
    const workers: FakeWorker[] = [];
    const kernel = new WorkerGeometryKernel(() => {
      const worker = createFakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const preview = {
      solids: [],
      curves: [],
      diagnostics: [],
      meshPreview: [
        {
          positions: new Float32Array([0, 0, 0]),
          id: "plate-seg-0",
          role: "baseplate-segment" as const,
        },
      ],
      peanutKeyPlan: { featureId: "plate", count: 2 },
    };

    const pending = kernel.withExportParts(preview);
    expect(workers).toHaveLength(1);
    expect(workers[0]!.terminated).toBe(false);
    expect(workers[0]!.posted[0]).toMatchObject({ type: "peanuts" });

    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    const indices = new Uint32Array([0, 1, 2]);
    const posted = workers[0]!.posted[0] as { id: number };
    workers[0]!.onmessage?.({
      data: {
        id: posted.id,
        ok: true,
        result: {
          solids: [],
          curves: [],
          diagnostics: [],
          meshPreview: [
            {
              positions,
              normals,
              indices,
              id: "peanut",
              label: "peanut",
              role: "peanut",
            },
          ],
        },
      },
    } as MessageEvent);

    const exported = await pending;
    expect(exported.meshPreview.filter((mesh) => mesh.role === "peanut")).toHaveLength(
      2,
    );
    expect(preview.meshPreview).toHaveLength(1);
    kernel.dispose();
  });

  it("does not rebuild the plate without an export document", async () => {
    const workers: FakeWorker[] = [];
    const kernel = new WorkerGeometryKernel(() => {
      const worker = createFakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const preview = {
      solids: [],
      curves: [],
      diagnostics: [],
      meshPreview: [
        {
          positions: new Float32Array([0, 0, 0]),
          id: "plate-seg-0",
          role: "baseplate-segment" as const,
        },
      ],
      peanutKeyPlan: { featureId: "plate", count: 1 },
    };

    const pending = kernel.withExportParts(preview);
    expect(workers).toHaveLength(1);
    expect(workers[0]!.terminated).toBe(false);
    expect(workers[0]!.posted[0]).toMatchObject({ type: "peanuts" });

    const posted = workers[0]!.posted[0] as { id: number };
    workers[0]!.onmessage?.({
      data: {
        id: posted.id,
        ok: true,
        result: {
          solids: [],
          curves: [],
          diagnostics: [],
          meshPreview: [
            {
              positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
              normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
              indices: new Uint32Array([0, 1, 2]),
              role: "peanut",
            },
          ],
        },
      },
    } as MessageEvent);
    await pending;
    kernel.dispose();
  });

  it("requests plate STEP solids only when exporting STEP", async () => {
    const workers: FakeWorker[] = [];
    const kernel = new WorkerGeometryKernel(() => {
      const worker = createFakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const doc = sampleDocument();
    const preview = {
      solids: [],
      curves: [],
      diagnostics: [],
      meshPreview: [
        {
          positions: new Float32Array([0, 0, 0]),
          id: "plate-seg-0",
          role: "baseplate-segment" as const,
        },
      ],
      peanutKeyPlan: { featureId: "plate", count: 1 },
    };

    const pending = kernel.withExportParts(preview, { document: doc, step: true });
    expect(workers[0]!.posted[0]).toMatchObject({
      type: "exportSolids",
      mesh: false,
      step: true,
    });

    const first = workers[0]!.posted[0] as { id: number };
    const step = new Uint8Array([1, 2, 3]);
    workers[0]!.onmessage?.({
      data: {
        id: first.id,
        ok: true,
        result: {
          solids: [
            {
              id: "plate-seg-0",
              label: "segment-0-0-2x2",
              role: "baseplate-segment",
              step,
            },
          ],
          curves: [],
          diagnostics: [],
          meshPreview: [],
        },
      },
    } as MessageEvent);

    await Promise.resolve();
    expect(workers[0]!.posted[1]).toMatchObject({ type: "peanuts" });
    const second = workers[0]!.posted[1] as { id: number };
    workers[0]!.onmessage?.({
      data: {
        id: second.id,
        ok: true,
        result: {
          solids: [],
          curves: [],
          diagnostics: [],
          meshPreview: [
            {
              positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
              normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
              indices: new Uint32Array([0, 1, 2]),
              role: "peanut",
            },
          ],
        },
      },
    } as MessageEvent);

    const exported = await pending;
    expect(exported.solids).toHaveLength(1);
    expect(exported.solids[0]?.step).toBe(step);
    expect(exported.meshPreview.filter((mesh) => mesh.role === "peanut")).toHaveLength(
      1,
    );
    kernel.dispose();
  });

  it("requests an OpenCascade tessellation when exporting STL", async () => {
    const workers: FakeWorker[] = [];
    const kernel = new WorkerGeometryKernel(() => {
      const worker = createFakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const doc = sampleDocument();
    const preview = {
      solids: [],
      curves: [],
      diagnostics: [],
      meshPreview: [
        {
          positions: new Float32Array([0, 0, 0]),
          id: "plate-seg-0",
          role: "baseplate-segment" as const,
        },
      ],
    };

    const pending = kernel.withExportParts(preview, { document: doc, mesh: true });
    expect(workers[0]!.posted[0]).toMatchObject({
      type: "exportSolids",
      mesh: true,
      step: false,
    });

    const ocPositions = new Float32Array([9, 9, 9, 8, 8, 8, 7, 7, 7]);
    const first = workers[0]!.posted[0] as { id: number };
    workers[0]!.onmessage?.({
      data: {
        id: first.id,
        ok: true,
        result: {
          solids: [],
          curves: [],
          diagnostics: [],
          meshPreview: [
            {
              positions: ocPositions,
              normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
              indices: new Uint32Array([0, 1, 2]),
              id: "plate-seg-0",
              role: "baseplate-segment",
            },
          ],
        },
      },
    } as MessageEvent);

    const exported = await pending;
    expect(exported.meshPreview[0]?.positions).toBe(ocPositions);
    expect(preview.meshPreview[0]?.positions[0]).toBe(0);
    kernel.dispose();
  });

  it("forwards export progress without resolving the request", async () => {
    const workers: FakeWorker[] = [];
    const kernel = new WorkerGeometryKernel(() => {
      const worker = createFakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const doc = sampleDocument();
    const preview = {
      solids: [],
      curves: [],
      diagnostics: [],
      meshPreview: [
        {
          positions: new Float32Array([0, 0, 0]),
          id: "plate-seg-0",
          role: "baseplate-segment" as const,
        },
      ],
    };
    const labels: string[] = [];
    const pending = kernel.withExportParts(preview, {
      document: doc,
      mesh: true,
      onProgress: (progress) => {
        labels.push(progress.label);
      },
    });
    expect(labels[0]).toMatch(/Tessellat/i);

    const first = workers[0]!.posted[0] as { id: number };
    workers[0]!.onmessage?.({
      data: {
        id: first.id,
        progress: true,
        label: "Building segment 1 of 2…",
        fraction: 0,
      },
    } as MessageEvent);

    let resolved = false;
    const done = pending.then((result) => {
      resolved = true;
      return result;
    });
    await Promise.resolve();
    expect(resolved).toBe(false);
    expect(labels).toContain("Building segment 1 of 2…");

    workers[0]!.onmessage?.({
      data: {
        id: first.id,
        ok: true,
        result: {
          solids: [],
          curves: [],
          diagnostics: [],
          meshPreview: [
            {
              positions: new Float32Array([9, 9, 9, 8, 8, 8, 7, 7, 7]),
              normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
              indices: new Uint32Array([0, 1, 2]),
              id: "plate-seg-0",
              role: "baseplate-segment",
            },
          ],
        },
      },
    } as MessageEvent);

    await done;
    expect(resolved).toBe(true);
    kernel.dispose();
  });
});
