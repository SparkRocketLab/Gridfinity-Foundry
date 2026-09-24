import { getManifold } from "replicad";

/** True after the evaluate worker (or a test) has called `setManifold`. */
export function isManifoldReady(): boolean {
  try {
    getManifold();
    return true;
  } catch {
    return false;
  }
}
