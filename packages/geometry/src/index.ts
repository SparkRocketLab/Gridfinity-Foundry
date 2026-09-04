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
 * Geometry kernel boundary. Implementations must run OCCT work in a Web Worker.
 * This stub returns empty previews until the WASM worker is wired.
 */
export interface GeometryKernel {
  evaluate(document: StudioDocument): Promise<EvaluationResult>;
}

export class StubGeometryKernel implements GeometryKernel {
  async evaluate(_document: StudioDocument): Promise<EvaluationResult> {
    return {
      solids: [],
      curves: [],
      diagnostics: [
        {
          message: "Geometry kernel not implemented yet",
          severity: "warning",
        },
      ],
      meshPreview: [],
    };
  }
}

export function createGeometryKernel(): GeometryKernel {
  return new StubGeometryKernel();
}
