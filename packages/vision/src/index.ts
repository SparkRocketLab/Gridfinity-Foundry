import type { Calibration, Polygon, Tool, Vec2 } from "@gridfinity-studio/document";
import { identityTransform2D, offsetPolygon } from "@gridfinity-studio/document";
import type { VisionBackend } from "./backend.js";
import { StubVisionBackend } from "./stub.js";
import { SamOnnxVisionBackend } from "./samOnnx.js";
import type { TraceSuggestion } from "./types.js";
import { applyHomography } from "./homography.js";

export type {
  RasterImage,
  TracePromptPoint,
  TraceRequest,
  TraceSuggestion,
} from "./types.js";
export type { VisionBackend } from "./backend.js";
export { StubVisionBackend } from "./stub.js";
export { SamOnnxVisionBackend, DEFAULT_SAM_MODELS } from "./samOnnx.js";
export { floodFillTrace } from "./floodFill.js";
export { detectToolsOnPaper, pointInPolygon } from "./detectTools.js";
export type { DetectedTool } from "./detectTools.js";
export { maskToPolygons, ramerDouglasPeucker, convexHull, maskContour } from "./maskToPolygons.js";
export {
  detectPaperCorners,
  orderPaperCorners,
  orientPaperCorners,
  clampPointToImage,
} from "./detectPaper.js";
export type { DetectPaperResult } from "./detectPaper.js";
export {
  applyHomography,
  computeHomography,
  invertHomography,
  mmPerPixelFromSegment,
  similarityFromSegment,
  warpImage,
} from "./homography.js";
export type { Homography, ImageBuffer } from "./homography.js";
export { PAPER_PRESETS, paperPreset, paperWorldCorners } from "./paper.js";
export type { PaperPreset, PaperPresetId } from "./paper.js";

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

export function mapPolygonsToWorld(
  polygons: Polygon[],
  calibration: Calibration | undefined,
): Polygon[] {
  if (!calibration?.homography || calibration.homography.length < 9) {
    return polygons;
  }
  const h = calibration.homography;
  return polygons.map((poly) => ({
    ...poly,
    points: poly.points.map((p) => applyHomography(h, p)),
    holes: poly.holes?.map((ring) => ring.map((p) => applyHomography(h, p))),
  }));
}

export function offsetToolPolygons(
  polygons: Polygon[],
  clearanceMm: number,
): Polygon[] {
  if (clearanceMm === 0) {
    return polygons;
  }
  return polygons.map((poly) => ({
    ...poly,
    points: offsetPolygon(poly.points, clearanceMm),
    holes: poly.holes?.map((ring) => offsetPolygon(ring, -clearanceMm)),
  }));
}

export function createVisionBackend(): VisionBackend {
  if (typeof window === "undefined") {
    return new StubVisionBackend();
  }
  return new SamOnnxVisionBackend();
}
