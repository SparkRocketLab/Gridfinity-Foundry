import type { Calibration, Polygon, Vec2 } from "@gridfinity-studio/document";

export type TracePromptPoint = {
  x: number;
  y: number;
  /** 1 = foreground, 0 = background. */
  label: 0 | 1;
};

export type RasterImage = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

export type TraceRequest = {
  imageUri: string;
  calibration?: Calibration;
  prompts?: TracePromptPoint[];
  /** Injected pixels for tests / backends that already decoded the photo. */
  image?: RasterImage;
};

export type TraceSuggestion = {
  polygons: Polygon[];
  confidence: number;
};

export type Vec2Point = Vec2;
