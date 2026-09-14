import type { StudioDocument } from "@gridfinity-studio/document";

export type MeshPreview = {
  positions: Float32Array;
  normals?: Float32Array;
  indices?: Uint32Array;
  /** Stable id for export / UI (e.g. segment or clip). */
  id?: string;
  /** Human-readable label for filenames and UI. */
  label?: string;
  role?: "baseplate-segment" | "peanut" | "insert" | "bin";
  /** Optional viewport hex color (preview only; ignored by exporters). */
  color?: string;
};

/** B-rep export payload from the OpenCascade kernel. */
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
  /** Male peanut keys are built at export time, not for the viewport. */
  peanutKeyPlan?: { featureId: string; count: number };
};

/**
 * Geometry kernel boundary. Implementations should keep heavy work off the UI thread
 * (e.g. via a Web Worker). Meshes are previews/export triangulation — never document truth.
 */
export type ExportProgress = {
  label: string;
  fraction: number;
};

export type ExportPartsOptions = {
  /** Tessellate the OpenCascade solid for STL. Preview keeps the fast mesh. */
  mesh?: boolean;
  /** Rebuild B-rep STEP for baseplate segments. Preview skips this. */
  step?: boolean;
  /** Needed when {@link mesh} or {@link step} is true so the worker can rebuild. */
  document?: StudioDocument;
  onProgress?: (progress: ExportProgress) => void;
};

export interface GeometryKernel {
  evaluate(document: StudioDocument): Promise<EvaluationResult>;
  /** Drop in-flight work. No-op for sync mesh kernels. */
  cancel?(): void;
  /** Add peanut keys (and other export-only parts) just before download. */
  withExportParts(
    evaluation: EvaluationResult,
    options?: ExportPartsOptions,
  ): Promise<EvaluationResult>;
}
