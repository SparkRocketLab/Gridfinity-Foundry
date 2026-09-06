import type { StudioDocument } from "@gridfinity-studio/document";
import {
  normalizeBaseplateFeature,
  normalizeSpacers,
  segmentAssemblyOriginMm,
  spacersForSegment,
  splitBaseplatePlan,
} from "@gridfinity-studio/gridfinity";
import { buildBaseplateMesh } from "./buildBaseplateMesh.js";
import type { EvaluationResult, GeometryKernel, MeshPreview } from "../types.js";

function translateMesh(
  mesh: {
    positions: Float32Array;
    normals: Float32Array;
    indices: Uint32Array;
  },
  dx: number,
  dy: number,
  dz = 0,
): { positions: Float32Array; normals: Float32Array; indices: Uint32Array } {
  const positions = new Float32Array(mesh.positions.length);
  for (let i = 0; i < mesh.positions.length; i += 3) {
    positions[i] = mesh.positions[i]! + dx;
    positions[i + 1] = mesh.positions[i + 1]! + dy;
    positions[i + 2] = mesh.positions[i + 2]! + dz;
  }
  return {
    positions,
    normals: mesh.normals,
    indices: mesh.indices,
  };
}

function toPreview(
  mesh: {
    positions: Float32Array;
    normals: Float32Array;
    indices: Uint32Array;
  },
  meta: Pick<MeshPreview, "id" | "label" | "role">,
): MeshPreview {
  return {
    positions: mesh.positions,
    normals: mesh.normals,
    indices: mesh.indices,
    ...meta,
  };
}

/** Evaluate baseplate features into triangle meshes (sync). */
export function evaluateDocumentMeshes(
  document: StudioDocument,
): EvaluationResult {
  const meshPreview: MeshPreview[] = [];
  const diagnostics: EvaluationResult["diagnostics"] = [];

  for (const raw of document.features) {
    if (raw.kind !== "baseplate") {
      continue;
    }
    try {
      const feature = normalizeBaseplateFeature(raw);
      if (feature.kind !== "baseplate") {
        continue;
      }

      const plan = splitBaseplatePlan({
        unitsX: feature.unitsX,
        unitsY: feature.unitsY,
        buildPlateWidthMm: feature.buildPlateWidthMm,
        buildPlateDepthMm: feature.buildPlateDepthMm,
        splitToBuildPlate: feature.splitToBuildPlate,
        profile: document.gridfinity,
      });

      const plateSpacers = normalizeSpacers({
        westMm: feature.spacerWestMm,
        eastMm: feature.spacerEastMm,
        southMm: feature.spacerSouthMm,
        northMm: feature.spacerNorthMm,
      });

      for (const segment of plan.segments) {
        const spacers = spacersForSegment(plan, segment, plateSpacers);
        const local = buildBaseplateMesh({
          columns: segment.unitsX,
          rows: segment.unitsY,
          profile: document.gridfinity,
          magnets: feature.magnets,
          screws: feature.screws,
          spacers,
        });
        const origin = segmentAssemblyOriginMm(
          plan,
          segment,
          document.gridfinity,
          plateSpacers,
        );
        const placed = translateMesh(local, origin.x, origin.y);
        meshPreview.push(
          toPreview(placed, {
            id: `${feature.id}-${segment.id}`,
            label: `segment-${segment.tileRow}-${segment.tileCol}-${segment.unitsX}x${segment.unitsY}`,
            role: "baseplate-segment",
          }),
        );
      }

      if (plan.segments.length > 1) {
        diagnostics.push({
          message: `${plan.segments.length} segments`,
          severity: "warning",
        });
      }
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
