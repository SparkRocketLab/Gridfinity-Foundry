import { getOC } from "replicad";

/** True after the evaluate worker (or a test) has called `setOC`. */
export function isOpenCascadeReady(): boolean {
  try {
    getOC();
    return true;
  } catch {
    return false;
  }
}
