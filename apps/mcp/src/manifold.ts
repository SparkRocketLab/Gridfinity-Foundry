import { createRequire } from "node:module";
import { setManifold } from "replicad";
import { isManifoldReady } from "@gridfinity-studio/geometry";

const require = createRequire(import.meta.url);

let started: Promise<void> | null = null;

/** Load Manifold once so 3D mesh cavities can be evaluated in the agent. */
export function ensureManifold(): Promise<void> {
  if (isManifoldReady()) {
    return Promise.resolve();
  }
  if (!started) {
    const pending = import("manifold-3d").then(async (module) => {
      const wasmPath = require.resolve("manifold-3d/manifold.wasm");
      const manifold = await module.default({
        locateFile: () => wasmPath,
      });
      setManifold(manifold);
    });
    started = pending.catch((error: unknown) => {
      if (started === pending) {
        started = null;
      }
      throw error;
    });
  }
  return started;
}
