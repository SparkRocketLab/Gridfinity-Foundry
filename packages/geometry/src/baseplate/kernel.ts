import type { StudioDocument } from "@gridfinity-studio/document";
import { buildBaseplateMesh } from "./buildBaseplateMesh.js";
import type { EvaluationResult, GeometryKernel, MeshPreview } from "../types.js";

function toPreview(mesh: {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
}): MeshPreview {
  return {
    positions: mesh.positions,
    normals: mesh.normals,
    indices: mesh.indices,
  };
}

/** Evaluate baseplate features into triangle meshes (sync). */
export function evaluateDocumentMeshes(
  document: StudioDocument,
): EvaluationResult {
  const meshPreview: MeshPreview[] = [];
  const diagnostics: EvaluationResult["diagnostics"] = [];

  for (const feature of document.features) {
    if (feature.kind !== "baseplate") {
      continue;
    }
    try {
      const mesh = buildBaseplateMesh({
        columns: feature.unitsX,
        rows: feature.unitsY,
        profile: document.gridfinity,
      });
      meshPreview.push(toPreview(mesh));
    } catch (error) {
      diagnostics.push({
        message:
          error instanceof Error
            ? error.message
            : "Failed to build baseplate mesh",
        severity: "error",
      });
    }
  }

  if (meshPreview.length === 0 && diagnostics.length === 0) {
    diagnostics.push({
      message: "No baseplate feature in document",
      severity: "warning",
    });
  }

  return {
    solids: [],
    curves: [],
    diagnostics,
    meshPreview,
  };
}

/**
 * Geometry kernel that builds baseplate meshes.
 * Heavy work can be moved to a Worker via {@link WorkerGeometryKernel}.
 */
export class BaseplateMeshKernel implements GeometryKernel {
  async evaluate(document: StudioDocument): Promise<EvaluationResult> {
    return evaluateDocumentMeshes(document);
  }
}
