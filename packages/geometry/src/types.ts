import type { StudioDocument } from "@gridfinity-studio/document";

export type MeshPreview = {
  positions: Float32Array;
  normals?: Float32Array;
  indices?: Uint32Array;
  /** Stable id for export / UI (e.g. segment or clip). */
  id?: string;
  /** Human-readable label for filenames and UI. */
  label?: string;
  role?: "baseplate-segment" | "peanut" | "insert";
};

/** B-rep export payload from the OpenCascade insert kernel. */
export type SolidPreview = {
  id?: string;
  label?: string;
  role?: MeshPreview["role"];
  step: Uint8Array;
};

export type EvaluationResult = {
  solids: SolidPreview[];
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
