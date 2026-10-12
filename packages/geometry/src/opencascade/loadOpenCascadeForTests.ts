import { createRequire } from "node:module";
import { setOC } from "replicad";
import opencascade from "replicad-opencascadejs";
import { isOpenCascadeReady } from "./runtime.js";

const require = createRequire(import.meta.url);

let started: Promise<void> | null = null;

/**
 * Load OpenCascade WASM once for Node Vitest suites.
 * Mirrors the evaluate worker bootstrap without Vite's `?url` import.
 */
export function loadOpenCascadeForTests(): Promise<void> {
  if (isOpenCascadeReady()) {
    return Promise.resolve();
  }
  if (!started) {
    // Vitest does not polyfill import.meta.resolve; use createRequire.
    const wasmPath = require.resolve("replicad-opencascadejs/wasm");
    started = opencascade({
      locateFile: () => wasmPath,
    }).then((oc) => {
      setOC(oc);
    });
  }
  return started;
}
