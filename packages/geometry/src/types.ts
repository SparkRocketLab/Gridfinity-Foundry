import type { StudioDocument } from "@gridfinity-studio/document";

export type MeshPreview = {
  positions: Float32Array;
  normals?: Float32Array;
  indices?: Uint32Array;
};

export type EvaluationResult = {
  solids: unknown[];
  curves: unknown[];
  diagnostics: Array<{ message: string; severity: "error" | "warning" }>;
  meshPreview: MeshPreview[];
};

/**
 * Geometry kernel boundary. Implementations should keep heavy work off the UI thread
 * (e.g. via a Web Worker). Meshes are previews/export triangulation — never document truth.
 */
export interface GeometryKernel {
  evaluate(document: StudioDocument): Promise<EvaluationResult>;
}
