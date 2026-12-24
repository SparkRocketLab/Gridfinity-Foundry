import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import mjsUrl from "onnxruntime-web/ort-wasm-simd-threaded.mjs?url";
import jsepWasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url";
import jsepMjsUrl from "onnxruntime-web/ort-wasm-simd-threaded.jsep.mjs?url";
import type { OrtWasmAssets } from "@gridfinity-studio/vision";

/** Hashed Vite URLs for the ONNX Runtime WASM files shipped with the studio. */
export const ORT_WASM_ASSETS: OrtWasmAssets = {
  wasm: {
    wasm: wasmUrl,
    mjs: mjsUrl,
  },
  webgpu: {
    wasm: jsepWasmUrl,
    mjs: jsepMjsUrl,
  },
};
