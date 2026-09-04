import type {
  Calibration,
  Polygon,
  Tool,
  Vec2,
} from "@gridfinity-studio/document";
import { identityTransform2D } from "@gridfinity-studio/document";

export type TraceRequest = {
  imageUri: string;
  calibration?: Calibration;
};

export type TraceSuggestion = {
  polygons: Polygon[];
  confidence: number;
};

/**
 * Vision backends must return document patches (polygons / calibrations),
 * never meshes. Swap cloud, ONNX, or classic CV behind this interface.
 */
export interface VisionBackend {
  trace(request: TraceRequest): Promise<TraceSuggestion>;
}

export class StubVisionBackend implements VisionBackend {
  async trace(_request: TraceRequest): Promise<TraceSuggestion> {
    return { polygons: [], confidence: 0 };
  }
}

export function suggestionToToolDraft(
  suggestion: TraceSuggestion,
  name: string,
  depthMm: number,
): Omit<Tool, "id"> {
  return {
    name,
    outlines: suggestion.polygons,
    transform: identityTransform2D(),
    depthProfile: { kind: "constant", depthMm },
  };
}

export function estimateLengthMm(
  a: Vec2,
  b: Vec2,
  mmPerPixel: number,
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.hypot(dx, dy) * mmPerPixel;
}

export function createVisionBackend(): VisionBackend {
  return new StubVisionBackend();
}
