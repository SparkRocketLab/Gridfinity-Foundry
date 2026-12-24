import { describe, expect, it } from "vitest";
import { ORT_WASM_ASSETS } from "./ortWasmAssets";

function urlsOf(assets: typeof ORT_WASM_ASSETS): string[] {
  return [
    assets.wasm.wasm,
    assets.wasm.mjs,
    assets.webgpu.wasm,
    assets.webgpu.mjs,
  ];
}

describe("ORT WASM assets", () => {
  it("resolves ONNX Runtime WASM files to local bundled URLs", () => {
    for (const url of urlsOf(ORT_WASM_ASSETS)) {
      expect(url.length).toBeGreaterThan(0);
      expect(url).not.toMatch(/^https?:\/\//i);
      expect(url).not.toMatch(/jsdelivr/i);
    }
    expect(ORT_WASM_ASSETS.wasm.wasm).toMatch(/ort-wasm-simd-threaded.*\.wasm/);
    expect(ORT_WASM_ASSETS.wasm.mjs).toMatch(/ort-wasm-simd-threaded.*\.mjs/);
    expect(ORT_WASM_ASSETS.webgpu.wasm).toMatch(
      /ort-wasm-simd-threaded\.jsep.*\.wasm/,
    );
    expect(ORT_WASM_ASSETS.webgpu.mjs).toMatch(
      /ort-wasm-simd-threaded\.jsep.*\.mjs/,
    );
  });
});
