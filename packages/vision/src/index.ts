import type { VisionBackend } from "./backend.js";
import { StubVisionBackend } from "./stub.js";
import { SamOnnxVisionBackend } from "./samOnnx.js";

export type {
  RasterImage,
  TracePromptPoint,
  TraceRequest,
  TraceSuggestion,
} from "./types.js";
export type { VisionBackend } from "./backend.js";
export { StubVisionBackend } from "./stub.js";
export {
  SamOnnxVisionBackend,
  DEFAULT_SAM_MODELS,
  configureOrtWasmPaths,
  ortWasmPathsFor,
} from "./samOnnx.js";
export type {
  OrtWasmAssets,
  OrtWasmFilePaths,
  OrtWasmRuntime,
} from "./samOnnx.js";
export { detectToolsOnPaper } from "./detectTools.js";
export type { DetectedTool } from "./detectTools.js";
export { maskToPolygons } from "./maskToPolygons.js";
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
  homographyWithKnownLength,
  invertHomography,
  mmPerPixelFromSegment,
  multiplyHomography,
  similarityFromSegment,
  warpImage,
} from "./homography.js";
export type { Homography, ImageBuffer } from "./homography.js";
export { PAPER_PRESETS, paperPreset, paperWorldCorners } from "./paper.js";
export type { PaperPreset, PaperPresetId } from "./paper.js";

export function createVisionBackend(): VisionBackend {
  if (typeof window === "undefined") {
    return new StubVisionBackend();
  }
  return new SamOnnxVisionBackend();
}
