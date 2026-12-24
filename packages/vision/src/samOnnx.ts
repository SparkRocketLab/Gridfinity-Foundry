import type { TraceRequest, TraceSuggestion } from "./types.js";
import type { VisionBackend } from "./backend.js";
import { floodFillTrace } from "./floodFill.js";
import { maskToPolygons } from "./maskToPolygons.js";

export type SamModelUrls = {
  encoder: string;
  decoder: string;
};

export const DEFAULT_SAM_MODELS: SamModelUrls = {
  encoder: "/models/sam2-tiny-encoder.onnx",
  decoder: "/models/sam2-tiny-decoder.onnx",
};

type OrtModule = typeof import("onnxruntime-web");

export type OrtWasmRuntime = "wasm" | "webgpu";

export type OrtWasmFilePaths = {
  wasm: string;
  mjs: string;
};

export type OrtWasmAssets = {
  wasm: OrtWasmFilePaths;
  webgpu: OrtWasmFilePaths;
};

let configuredOrtWasmPaths: OrtWasmAssets | null = null;

/** Point ONNX Runtime at WASM files shipped with the app. */
export function configureOrtWasmPaths(paths: OrtWasmAssets): void {
  configuredOrtWasmPaths = paths;
}

export function ortWasmPathsFor(
  runtime: OrtWasmRuntime,
): OrtWasmFilePaths | null {
  return configuredOrtWasmPaths?.[runtime] ?? null;
}

async function decodeImage(
  request: TraceRequest,
): Promise<{ width: number; height: number; data: Uint8ClampedArray } | null> {
  if (request.image) {
    return request.image;
  }
  if (typeof document === "undefined") {
    return null;
  }
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Failed to load photo"));
      img.src = request.imageUri;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return null;
    }
    ctx.drawImage(img, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return {
      width: pixels.width,
      height: pixels.height,
      data: pixels.data,
    };
  } catch {
    return null;
  }
}

async function loadOrt(runtime: OrtWasmRuntime): Promise<OrtModule | null> {
  try {
    const ort = await import("onnxruntime-web");
    const paths = ortWasmPathsFor(runtime);
    if (paths) {
      ort.env.wasm.wasmPaths = paths;
    }
    return ort;
  } catch {
    return null;
  }
}

async function fetchAndCache(url: string): Promise<ArrayBuffer | null> {
  try {
    if (typeof caches !== "undefined") {
      const cache = await caches.open("gridfinity-sam2");
      const hit = await cache.match(url);
      if (hit) {
        return hit.arrayBuffer();
      }
      const response = await fetch(url);
      if (!response.ok) {
        return null;
      }
      await cache.put(url, response.clone());
      return response.arrayBuffer();
    }
    const response = await fetch(url);
    if (!response.ok) {
      return null;
    }
    return response.arrayBuffer();
  } catch {
    return null;
  }
}

/**
 * SAM2-tiny ONNX backend. Encodes once per photo; decoder is click-prompted.
 * Falls back to flood-fill when weights or ORT are unavailable so tracing
 * still works offline / in tests.
 */
export class SamOnnxVisionBackend implements VisionBackend {
  private readonly models: SamModelUrls;
  private encoder: import("onnxruntime-web").InferenceSession | null = null;
  private decoder: import("onnxruntime-web").InferenceSession | null = null;
  private embedding: import("onnxruntime-web").Tensor | null = null;
  private encodedUri: string | null = null;
  private loadAttempted = false;
  private ort: OrtModule | null = null;

  constructor(models: SamModelUrls = DEFAULT_SAM_MODELS) {
    this.models = models;
  }

  private async ensureSessions(): Promise<boolean> {
    if (this.encoder && this.decoder) {
      return true;
    }
    if (this.loadAttempted) {
      return false;
    }
    this.loadAttempted = true;
    const runtime: OrtWasmRuntime =
      typeof navigator !== "undefined" && "gpu" in navigator ? "webgpu" : "wasm";
    this.ort = await loadOrt(runtime);
    if (!this.ort) {
      return false;
    }
    const [encBuf, decBuf] = await Promise.all([
      fetchAndCache(this.models.encoder),
      fetchAndCache(this.models.decoder),
    ]);
    if (!encBuf || !decBuf) {
      return false;
    }
    try {
      const providers: import("onnxruntime-web").InferenceSession.SessionOptions["executionProviders"] =
        runtime === "webgpu" ? ["webgpu", "wasm"] : ["wasm"];
      this.encoder = await this.ort.InferenceSession.create(encBuf, {
        executionProviders: providers,
      });
      this.decoder = await this.ort.InferenceSession.create(decBuf, {
        executionProviders: providers,
      });
      return true;
    } catch {
      this.encoder = null;
      this.decoder = null;
      return false;
    }
  }

  private async trySam(request: TraceRequest): Promise<TraceSuggestion | null> {
    const ready = await this.ensureSessions();
    if (!ready || !this.encoder || !this.decoder || !this.ort) {
      return null;
    }
    const image = await decodeImage(request);
    const prompts = request.prompts ?? [];
    if (!image || prompts.length === 0) {
      return null;
    }
    const size = 1024;
    const pixels = new Float32Array(3 * size * size);
    const scaleX = image.width / size;
    const scaleY = image.height / size;
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const sx = Math.min(image.width - 1, Math.floor(x * scaleX));
        const sy = Math.min(image.height - 1, Math.floor(y * scaleY));
        const i = (sy * image.width + sx) * 4;
        const o = y * size + x;
        pixels[o] = image.data[i]! / 255;
        pixels[size * size + o] = image.data[i + 1]! / 255;
        pixels[2 * size * size + o] = image.data[i + 2]! / 255;
      }
    }
    const imageTensor = new this.ort.Tensor("float32", pixels, [1, 3, size, size]);
    if (this.encodedUri !== request.imageUri || !this.embedding) {
      const enc = await this.encoder.run({ image: imageTensor });
      const first = Object.values(enc)[0];
      if (!first) {
        return null;
      }
      this.embedding = first;
      this.encodedUri = request.imageUri;
    }
    const n = prompts.length;
    const coords = new Float32Array(n * 2);
    const labels = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      coords[i * 2] = (prompts[i]!.x / image.width) * size;
      coords[i * 2 + 1] = (prompts[i]!.y / image.height) * size;
      labels[i] = prompts[i]!.label;
    }
    const feeds: Record<string, import("onnxruntime-web").Tensor> = {
      image_embed: this.embedding,
      point_coords: new this.ort.Tensor("float32", coords, [1, n, 2]),
      point_labels: new this.ort.Tensor("float32", labels, [1, n]),
    };
    let dec;
    try {
      dec = await this.decoder.run(feeds);
    } catch {
      return null;
    }
    const maskTensor =
      dec.masks ?? dec.low_res_masks ?? Object.values(dec)[0];
    if (!maskTensor) {
      return null;
    }
    const arr = maskTensor.data as Float32Array;
    const dims = maskTensor.dims;
    const mh = dims[dims.length - 2] ?? size;
    const mw = dims[dims.length - 1] ?? size;
    const offset = arr.length - mh * mw;
    const mask = new Uint8Array(image.width * image.height);
    for (let y = 0; y < image.height; y += 1) {
      const my = Math.min(mh - 1, Math.round((y / image.height) * mh));
      for (let x = 0; x < image.width; x += 1) {
        const mx = Math.min(mw - 1, Math.round((x / image.width) * mw));
        const v = arr[offset + my * mw + mx]!;
        if (v > 0) {
          mask[y * image.width + x] = 1;
        }
      }
    }
    const polygons = maskToPolygons(mask, image.width, image.height, {
      simplifyEpsilon: 1.5,
    });
    return { polygons, confidence: 0.8 };
  }

  async trace(request: TraceRequest): Promise<TraceSuggestion> {
    const sam = await this.trySam(request);
    if (sam && sam.polygons.length > 0) {
      return sam;
    }
    const image = await decodeImage(request);
    if (!image) {
      return { polygons: [], confidence: 0 };
    }
    return floodFillTrace(image, request.prompts ?? []);
  }
}
