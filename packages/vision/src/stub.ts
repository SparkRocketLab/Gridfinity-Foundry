import type { VisionBackend } from "./backend.js";
import type { TraceRequest, TraceSuggestion } from "./types.js";

export class StubVisionBackend implements VisionBackend {
  async trace(_request: TraceRequest): Promise<TraceSuggestion> {
    return { polygons: [], confidence: 0 };
  }
}
