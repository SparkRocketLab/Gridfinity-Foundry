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
  /**
   * Unit-grid layout in mesh XY (before 3MF localization). Used to nest
   * peanuts in real cell centers when the plate has edge spacers.
   */
  grid?: {
    columns: number;
    rows: number;
    pitchMm: number;
    originX: number;
    originY: number;
  };
  /** Optional viewport hex color. 3MF export paints from role and pocket floors. */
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

/** Optional CAD asset bytes keyed by asset uri (or asset id). */
export type CadAssetBytes = Record<string, ArrayBuffer>;

export type EvaluateOptions = {
  assetBytes?: CadAssetBytes;
  /** Fired during long mesh builds (e.g. STL solidify + boolean). */
  onProgress?: (progress: ExportProgress) => void;
  /** Preview path: tessellate inserts and skip STEP until download. */
  skipStep?: boolean;
};

export type ExportPartsOptions = {
  /** Tessellate the OpenCascade solid for STL. Preview keeps the fast mesh. */
  mesh?: boolean;
  /** Rebuild B-rep STEP for baseplate segments. Preview skips this. */
  step?: boolean;
  /** Needed when {@link mesh} or {@link step} is true so the worker can rebuild. */
  document?: StudioDocument;
  /** CAD blobs for mesh-cutout tools (same keys as evaluate). */
  assetBytes?: CadAssetBytes;
  onProgress?: (progress: ExportProgress) => void;
};

export interface GeometryKernel {
  evaluate(
    document: StudioDocument,
    options?: EvaluateOptions,
  ): Promise<EvaluationResult>;
  /** Drop in-flight work. No-op for sync mesh kernels. */
  cancel?(): void;
  /**
   * Measure AABB of an STL/STEP blob (worker + OpenCascade).
   * STEP also returns tessellated triangle positions for Orient preview.
   */
  measureCad?(
    bytes: ArrayBuffer,
    kind: "stl" | "step",
  ): Promise<{
    sizeX: number;
    sizeY: number;
    sizeZ: number;
    trianglePositions?: Float32Array;
  }>;
  /**
   * Fill a hollow STL and return a preview mesh + solidified binary STL
   * for Orient confirmation before the cavity boolean.
   */
  solidifyStl?(
    bytes: ArrayBuffer,
    onProgress?: (progress: { label: string; fraction: number }) => void,
  ): Promise<import("./insert/solidifyStlPreview.js").SolidifyStlResult>;
  /** Add peanut keys (and other export-only parts) just before download. */
  withExportParts(
    evaluation: EvaluationResult,
    options?: ExportPartsOptions,
  ): Promise<EvaluationResult>;
}
