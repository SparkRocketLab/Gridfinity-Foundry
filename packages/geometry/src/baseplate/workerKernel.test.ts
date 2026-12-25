import { describe, expect, it } from "vitest";
import {
  createEmptyDocument,
  identityTransform2D,
} from "@gridfinity-studio/document";
import {
  buildBaseplateFeature,
  buildBinShellFeature,
} from "@gridfinity-studio/gridfinity";
import {
  EvaluationCancelledError,
  WorkerGeometryKernel,
} from "./workerKernel.js";

type FakeWorker = {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  posted: unknown[];
  terminated: boolean;
  postMessage: (data: unknown, transfer?: Transferable[]) => void;
  terminate: () => void;
  onerror: ((event: ErrorEvent) => void) | null;
};

function createFakeWorker(): FakeWorker {
  return {
    onmessage: null,
    onerror: null,
    posted: [],
    terminated: false,
    postMessage(data: unknown, transfer?: Transferable[]) {
      this.posted.push({ data, transfer: transfer ?? [] });
    },
    terminate() {
      this.terminated = true;
    },
  };
}

function postedMessage(worker: FakeWorker, index = 0): {
  id: number;
  type?: string;
  skipStep?: boolean;
  assetBytes?: Record<string, ArrayBuffer>;
} {
  const posted = worker.posted[index] as
    | { data: { id: number; type?: string; skipStep?: boolean; assetBytes?: Record<string, ArrayBuffer> } }
    | { id: number; type?: string; skipStep?: boolean; assetBytes?: Record<string, ArrayBuffer> };
  return "data" in posted ? posted.data : posted;
}

function postedTransfer(worker: FakeWorker, index = 0): Transferable[] {
  const posted = worker.posted[index] as { transfer?: Transferable[] } | unknown;
  return posted && typeof posted === "object" && "transfer" in posted
    ? ((posted as { transfer?: Transferable[] }).transfer ?? [])
    : [];
}

function sampleDocument() {
  const doc = createEmptyDocument();
  doc.features.push(buildBaseplateFeature({ unitsX: 2, unitsY: 2 }));
  return doc;
}

describe("WorkerGeometryKernel", () => {
  it("replaces an in-flight evaluate without restarting the worker", async () => {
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
    const firstId = postedMessage(workers[0]!).id;

    const second = kernel.evaluate(doc);
    await expect(first).rejects.toBeInstanceOf(EvaluationCancelledError);
    expect(workers[0]!.terminated).toBe(false);
    expect(workers).toHaveLength(1);
    expect(workers[0]!.posted).toHaveLength(2);

    workers[0]!.onmessage?.({
      data: {
        id: firstId,
        ok: true,
        result: {
          solids: [],
          curves: [],
          diagnostics: [],
          meshPreview: [],
        },
      },
    } as MessageEvent);

    const secondId = postedMessage(workers[0]!, 1).id;
    workers[0]!.onmessage?.({
      data: {
        id: secondId,
        ok: true,
        result: {
          solids: [],
          curves: [],
          diagnostics: [],
          meshPreview: [
            {
              positions: new Float32Array([0, 0, 0]),
              role: "baseplate-segment",
            },
          ],
        },
      },
    } as MessageEvent);

    await expect(second).resolves.toMatchObject({
      meshPreview: [{ role: "baseplate-segment" }],
    });
    kernel.dispose();
  });

  it("recreates the worker after a crash", async () => {
    const workers: FakeWorker[] = [];
    const kernel = new WorkerGeometryKernel(() => {
      const worker = createFakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const pending = kernel.evaluate(sampleDocument());
    workers[0]!.onerror?.({ message: "boom" } as ErrorEvent);
    await expect(pending).rejects.toThrow(/boom|worker/i);
    expect(workers[0]!.terminated).toBe(true);
    expect(workers).toHaveLength(2);
    kernel.dispose();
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
    expect(postedMessage(workers[0]!)).toMatchObject({ type: "peanuts" });

    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    const indices = new Uint32Array([0, 1, 2]);
    const posted = postedMessage(workers[0]!);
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
      1,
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
    expect(postedMessage(workers[0]!)).toMatchObject({ type: "peanuts" });

    const posted = postedMessage(workers[0]!);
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

  it("requests insert STEP solids for a 3D mesh cutout export", async () => {
    const workers: FakeWorker[] = [];
    const kernel = new WorkerGeometryKernel(() => {
      const worker = createFakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const bin = buildBinShellFeature({
      id: "mesh-bin",
      unitsX: 2,
      unitsY: 2,
      heightUnits: 8,
    });
    const doc = {
      ...createEmptyDocument({ title: "3D cutout" }),
      features: [bin],
      assets: [{ id: "cad-tool", kind: "step" as const, uri: "cad://tool.step" }],
      tools: [
        {
          id: "tool-1",
          name: "Cutter",
          outlines: [
            {
              id: "foot",
              points: [
                { x: -4, y: -4 },
                { x: 4, y: -4 },
                { x: 4, y: 4 },
                { x: -4, y: 4 },
              ],
            },
          ],
          transform: identityTransform2D(),
          depthProfile: { kind: "constant" as const, depthMm: 12 },
          sourceAssetId: "cad-tool",
          clearanceMm: 0.5,
          outlineSpace: "world" as const,
          meshBoundsMm: { sizeX: 8, sizeY: 8, sizeZ: 8 },
          meshCutoutMode: "3d" as const,
        },
      ],
    };
    const preview = {
      solids: [],
      curves: [],
      diagnostics: [],
      meshPreview: [
        {
          positions: new Float32Array([0, 0, 0]),
          id: bin.id,
          role: "insert" as const,
        },
      ],
    };

    const pending = kernel.withExportParts(preview, {
      document: doc,
      step: true,
    });
    expect(postedMessage(workers[0]!)).toMatchObject({
      type: "exportSolids",
      mesh: false,
      step: true,
    });

    const first = postedMessage(workers[0]!);
    workers[0]!.onmessage?.({
      data: {
        id: first.id,
        ok: true,
        result: {
          solids: [
            {
              id: bin.id,
              label: "insert-2x2x8",
              role: "insert",
              step: new Uint8Array([1, 2, 3]),
            },
          ],
          curves: [],
          diagnostics: [],
          meshPreview: [],
        },
      },
    } as MessageEvent);
    const result = await pending;
    expect(result.solids).toHaveLength(1);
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
    expect(postedMessage(workers[0]!)).toMatchObject({
      type: "exportSolids",
      mesh: false,
      step: true,
    });

    const first = postedMessage(workers[0]!);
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
    expect(postedMessage(workers[0]!, 1)).toMatchObject({ type: "peanuts" });
    const second = postedMessage(workers[0]!, 1);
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
    expect(postedMessage(workers[0]!)).toMatchObject({
      type: "exportSolids",
      mesh: true,
      step: false,
    });

    const ocPositions = new Float32Array([9, 9, 9, 8, 8, 8, 7, 7, 7]);
    const first = postedMessage(workers[0]!);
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

    const first = postedMessage(workers[0]!);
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

  it("asks the worker to skip STEP during preview evaluate", async () => {
    const workers: FakeWorker[] = [];
    const kernel = new WorkerGeometryKernel(() => {
      const worker = createFakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const pending = kernel.evaluate(sampleDocument(), { skipStep: true });
    expect(postedMessage(workers[0]!)).toMatchObject({ skipStep: true });
    const posted = postedMessage(workers[0]!);
    workers[0]!.onmessage?.({
      data: {
        id: posted.id,
        ok: true,
        result: {
          solids: [],
          curves: [],
          diagnostics: [],
          meshPreview: [],
        },
      },
    } as MessageEvent);
    await pending;
    kernel.dispose();
  });

  it("reuses cached CAD bytes on a later evaluate", async () => {
    const workers: FakeWorker[] = [];
    const kernel = new WorkerGeometryKernel(() => {
      const worker = createFakeWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    });
    const bytes = new ArrayBuffer(8);
    const first = kernel.evaluate(sampleDocument(), {
      assetBytes: { "cad://part": bytes },
    });
    expect(postedTransfer(workers[0]!).length).toBeGreaterThan(0);
    const firstPosted = postedMessage(workers[0]!);
    workers[0]!.onmessage?.({
      data: {
        id: firstPosted.id,
        ok: true,
        result: {
          solids: [],
          curves: [],
          diagnostics: [],
          meshPreview: [],
        },
      },
    } as MessageEvent);
    await first;

    const second = kernel.evaluate(sampleDocument(), {
      assetBytes: { "cad://part": bytes },
    });
    expect(postedTransfer(workers[0]!, 1)).toHaveLength(0);
    expect(postedMessage(workers[0]!, 1).assetBytes).toBeUndefined();
    const secondPosted = postedMessage(workers[0]!, 1);
    workers[0]!.onmessage?.({
      data: {
        id: secondPosted.id,
        ok: true,
        result: {
          solids: [],
          curves: [],
          diagnostics: [],
          meshPreview: [],
        },
      },
    } as MessageEvent);
    await second;
    kernel.dispose();
  });
});
