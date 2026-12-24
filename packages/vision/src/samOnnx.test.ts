import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  configureOrtWasmPaths,
  ortWasmPathsFor,
} from "./samOnnx.js";

describe("SAM ONNX WASM paths", () => {
  it("does not load ONNX Runtime WASM from a CDN", () => {
    const source = readFileSync(new URL("./samOnnx.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/jsdelivr|cdn\./i);
  });

  it("returns the configured local WASM and WebGPU runtime files", () => {
    configureOrtWasmPaths({
      wasm: {
        wasm: "/assets/ort-wasm-simd-threaded.wasm",
        mjs: "/assets/ort-wasm-simd-threaded.mjs",
      },
      webgpu: {
        wasm: "/assets/ort-wasm-simd-threaded.jsep.wasm",
        mjs: "/assets/ort-wasm-simd-threaded.jsep.mjs",
      },
    });

    expect(ortWasmPathsFor("wasm")).toEqual({
      wasm: "/assets/ort-wasm-simd-threaded.wasm",
      mjs: "/assets/ort-wasm-simd-threaded.mjs",
    });
    expect(ortWasmPathsFor("webgpu")).toEqual({
      wasm: "/assets/ort-wasm-simd-threaded.jsep.wasm",
      mjs: "/assets/ort-wasm-simd-threaded.jsep.mjs",
    });
  });
});
