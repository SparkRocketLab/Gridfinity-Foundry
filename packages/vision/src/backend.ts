import type { TraceRequest, TraceSuggestion } from "./types.js";

/**
 * Vision backends must return document patches (polygons / calibrations),
 * never meshes. Swap cloud, ONNX, or classic CV behind this interface.
 */
export interface VisionBackend {
  trace(request: TraceRequest): Promise<TraceSuggestion>;
}
