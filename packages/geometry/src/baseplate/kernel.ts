import type { StudioDocument } from "@gridfinity-studio/document";
import {
  PEANUT,
  normalizeBaseplateFeature,
  normalizeSpacers,
  peanutHalfLengthMm,
  peanutSlotsForSegment,
  segmentAssemblyOriginMm,
  spacersForSegment,
  splitBaseplatePlan,
} from "@gridfinity-studio/gridfinity";
import { buildInsertMesh, pocketsFromDocument } from "../insert/buildInsertMesh.js";
import { isOpenCascadeReady } from "../opencascade/runtime.js";
import { buildBaseplateMesh } from "./buildBaseplateMesh.js";
import { buildPeanutMesh } from "./peanut.js";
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

function meshBoundsXY(mesh: {
  positions: Float32Array;
}): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const x = mesh.positions[i]!;
    const y = mesh.positions[i + 1]!;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return { minX, maxX, minY, maxY };
}

/** Evaluate baseplate features into triangle meshes (sync). */
export function evaluateDocumentMeshes(
  document: StudioDocument,
  options?: { skipInserts?: boolean },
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

      let peanutSlotTotal = 0;

      for (const segment of plan.segments) {
        const spacers = spacersForSegment(plan, segment, plateSpacers);
        const local = buildBaseplateMesh({
          columns: segment.unitsX,
          rows: segment.unitsY,
          profile: document.gridfinity,
          magnets: feature.magnets,
          screws: feature.screws,
          ultralight: feature.ultralight,
          interconnects: feature.interconnects,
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

        if (feature.interconnects) {
          peanutSlotTotal += peanutSlotsForSegment(
            segment.unitsX,
            segment.unitsY,
            document.gridfinity,
            spacers,
          ).length;
        }
      }

      if (feature.interconnects && peanutSlotTotal > 0) {
        const peanut = buildPeanutMesh();
        const assembly = meshBoundsXY({
          positions: (() => {
            // Bounds of all baseplate segments so far for this feature.
            const parts = meshPreview.filter(
              (m) =>
                m.role === "baseplate-segment" &&
                m.id?.startsWith(`${feature.id}-`),
            );
            const merged = new Float32Array(
              parts.reduce((n, m) => n + m.positions.length, 0),
            );
            let o = 0;
            for (const m of parts) {
              merged.set(m.positions, o);
              o += m.positions.length;
            }
            return merged;
          })(),
        });

        const peanutLen = peanutHalfLengthMm() * 2;
        const pitchX = peanutLen + PEANUT.peanutGapMm;
        const startX = assembly.maxX + PEANUT.stripGapMm + peanutLen / 2;
        const startY = assembly.minY + peanutLen / 2;

        // Pack peanuts in a row east of the plate; wrap into extra rows if needed.
        const cols = Math.max(
          1,
          Math.ceil(Math.sqrt(peanutSlotTotal)),
        );
        for (let i = 0; i < peanutSlotTotal; i += 1) {
          const col = i % cols;
          const row = Math.floor(i / cols);
          const placedPeanut = translateMesh(
            peanut,
            startX + col * pitchX,
            startY + row * pitchX,
          );
          meshPreview.push(
            toPreview(placedPeanut, {
              id: `${feature.id}-peanut-${i}`,
              label: `peanut-${i + 1}`,
              role: "peanut",
            }),
          );
        }

        diagnostics.push({
          message: `${peanutSlotTotal} peanut connector${peanutSlotTotal === 1 ? "" : "s"}`,
          severity: "warning",
        });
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

  if (!options?.skipInserts) {
    for (const raw of document.features) {
      if (raw.kind !== "binShell") {
        continue;
      }
      try {
        const mesh = buildInsertMesh({
          unitsX: raw.unitsX,
          unitsY: raw.unitsY,
          heightUnits: raw.heightUnits,
          profile: document.gridfinity,
          magnets: false,
          tray: true,
          wallThicknessMm: raw.wallThicknessMm,
          pocketOffsetMm: raw.pocketOffsetMm,
          pockets: pocketsFromDocument(document, raw),
        });
        meshPreview.push(
          toPreview(mesh, {
            id: raw.id,
            label: `insert-${raw.unitsX}x${raw.unitsY}x${raw.heightUnits}`,
            role: "insert",
          }),
        );
      } catch (error) {
        diagnostics.push({
          message:
            error instanceof Error
              ? error.message
              : "Failed to build insert mesh",
          severity: "error",
        });
      }
    }
  }

  if (
    meshPreview.length === 0 &&
    diagnostics.length === 0 &&
    !options?.skipInserts
  ) {
    diagnostics.push({
      message: "No meshable features in document",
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

async function appendOpenCascadeInserts(
  document: StudioDocument,
  result: EvaluationResult,
): Promise<void> {
  for (const raw of document.features) {
    if (raw.kind !== "binShell") {
      continue;
    }
    const label = `insert-${raw.unitsX}x${raw.unitsY}x${raw.heightUnits}`;
    const params = {
      unitsX: raw.unitsX,
      unitsY: raw.unitsY,
      heightUnits: raw.heightUnits,
      profile: document.gridfinity,
      magnets: false,
      tray: true as const,
      wallThicknessMm: raw.wallThicknessMm,
      pocketOffsetMm: raw.pocketOffsetMm,
      pockets: pocketsFromDocument(document, raw),
    };
    try {
      const { buildInsertSolid } = await import("../insert/buildInsertSolid.js");
      const built = await buildInsertSolid(params);
      result.meshPreview.push(
        toPreview(built.mesh, {
          id: raw.id,
          label,
          role: "insert",
        }),
      );
      result.solids.push({
        id: raw.id,
        label,
        role: "insert",
        step: built.step,
      });
      result.diagnostics.push(...built.diagnostics);
    } catch (error) {
      result.diagnostics.push({
        message:
          error instanceof Error
            ? `OpenCascade insert failed (${error.message}); using triangle mesh.`
            : "OpenCascade insert failed; using triangle mesh.",
        severity: "warning",
      });
      try {
        const mesh = buildInsertMesh(params);
        result.meshPreview.push(
          toPreview(mesh, {
            id: raw.id,
            label,
            role: "insert",
          }),
        );
      } catch (meshError) {
        result.diagnostics.push({
          message:
            meshError instanceof Error
              ? meshError.message
              : "Failed to build insert mesh",
          severity: "error",
        });
      }
    }
  }
  if (result.meshPreview.length === 0 && result.diagnostics.length === 0) {
    result.diagnostics.push({
      message: "No meshable features in document",
      severity: "warning",
    });
  }
}

/** Worker path: OpenCascade inserts when the WASM kernel is loaded. */
export async function evaluateDocument(
  document: StudioDocument,
): Promise<EvaluationResult> {
  if (!isOpenCascadeReady()) {
    return evaluateDocumentMeshes(document);
  }
  const result = evaluateDocumentMeshes(document, { skipInserts: true });
  await appendOpenCascadeInserts(document, result);
  return result;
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
