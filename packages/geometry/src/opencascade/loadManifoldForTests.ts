import { createRequire } from "node:module";
import Module from "manifold-3d";
import { setManifold } from "replicad";
import { isManifoldReady } from "./manifoldRuntime.js";

const require = createRequire(import.meta.url);

let started: Promise<void> | null = null;

/** Load Manifold WASM once for Node Vitest suites. */
export function loadManifoldForTests(): Promise<void> {
  if (isManifoldReady()) {
    return Promise.resolve();
  }
  if (!started) {
    const wasmPath = require.resolve("manifold-3d/manifold.wasm");
    started = Module({
      locateFile: () => wasmPath,
    }).then((manifold) => {
      setManifold(manifold);
    });
  }
  return started;
}
