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
import { buildInsertMesh, pocketsFromDocument, topLabelsFromDocument } from "../insert/buildInsertMesh.js";
import { lipSidesForSegment } from "../insert/lipSides.js";
import { pocketsForInsertSegment, topLabelsForInsertSegment } from "../insert/splitInsertPockets.js";
import { isOpenCascadeReady } from "../opencascade/runtime.js";
import { buildBaseplateMesh, type BaseplateMeshParams } from "./buildBaseplateMesh.js";
import { buildPeanutMesh } from "./peanut.js";
import type { EvaluationResult, ExportPartsOptions, GeometryKernel, MeshPreview } from "../types.js";

export type MeshEvaluateOptions = {
  skipInserts?: boolean;
  skipBaseplates?: boolean;
};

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

function segmentPositionsForFeature(
  result: EvaluationResult,
  featureId: string,
): Float32Array {
  const parts = result.meshPreview.filter(
    (m) => m.role === "baseplate-segment" && m.id?.startsWith(`${featureId}-`),
  );
  const merged = new Float32Array(parts.reduce((n, m) => n + m.positions.length, 0));
  let o = 0;
  for (const m of parts) {
    merged.set(m.positions, o);
    o += m.positions.length;
  }
  return merged;
}

function notePeanutKeys(
  result: EvaluationResult,
  featureId: string,
  count: number,
): void {
  if (count <= 0) {
    return;
  }
  result.peanutKeyPlan = { featureId, count };
  result.diagnostics.push({
    message: `${count} peanut connector${count === 1 ? "" : "s"}`,
    severity: "warning",
  });
}

function appendPeanutKeys(
  result: EvaluationResult,
  featureId: string,
  peanutSlotTotal: number,
  peanut: {
    mesh: {
      positions: Float32Array;
      normals: Float32Array;
      indices: Uint32Array;
    };
    step?: Uint8Array;
  },
  options?: { notify?: boolean },
): void {
  if (peanutSlotTotal <= 0) {
    return;
  }
  const assembly = meshBoundsXY({
    positions: segmentPositionsForFeature(result, featureId),
  });
  const peanutLen = peanutHalfLengthMm() * 2;
  const pitchX = peanutLen + PEANUT.peanutGapMm;
  const startX = assembly.maxX + PEANUT.stripGapMm + peanutLen / 2;
  const startY = assembly.minY + peanutLen / 2;
  const cols = Math.max(1, Math.ceil(Math.sqrt(peanutSlotTotal)));
  for (let i = 0; i < peanutSlotTotal; i += 1) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const id = `${featureId}-peanut-${i}`;
    const label = `peanut-${i + 1}`;
    result.meshPreview.push(
      toPreview(
        translateMesh(peanut.mesh, startX + col * pitchX, startY + row * pitchX),
        { id, label, role: "peanut" },
      ),
    );
    if (peanut.step) {
      result.solids.push({
        id,
        label,
        role: "peanut",
        step: peanut.step,
      });
    }
  }
  if (options?.notify !== false) {
    result.diagnostics.push({
      message: `${peanutSlotTotal} peanut connector${peanutSlotTotal === 1 ? "" : "s"}`,
      severity: "warning",
    });
  }
}

export function withPeanutKeys(
  result: EvaluationResult,
  peanut: {
    mesh: {
      positions: Float32Array;
      normals: Float32Array;
      indices: Uint32Array;
    };
    step?: Uint8Array;
  },
): EvaluationResult {
  const plan = result.peanutKeyPlan;
  if (!plan || plan.count <= 0) {
    return result;
  }
  if (result.meshPreview.some((mesh) => mesh.role === "peanut")) {
    return result;
  }
  const next: EvaluationResult = {
    ...result,
    meshPreview: [...result.meshPreview],
    solids: [...result.solids],
    diagnostics: [...result.diagnostics],
  };
  appendPeanutKeys(next, plan.featureId, plan.count, peanut, { notify: false });
  return next;
}

export function applyExportGeometry(
  evaluation: EvaluationResult,
  built: EvaluationResult,
): EvaluationResult {
  const byId = new Map(
    built.meshPreview
      .filter((mesh) => mesh.role === "baseplate-segment" && mesh.id)
      .map((mesh) => [mesh.id, mesh]),
  );
  const meshPreview =
    byId.size === 0
      ? evaluation.meshPreview
      : evaluation.meshPreview.map((mesh) => {
          if (mesh.role !== "baseplate-segment" || !mesh.id) {
            return mesh;
          }
          return byId.get(mesh.id) ?? mesh;
        });
  return {
    ...evaluation,
    meshPreview: [...meshPreview],
    solids: [...evaluation.solids, ...built.solids],
    diagnostics: [...evaluation.diagnostics, ...built.diagnostics],
  };
}

export async function buildPeanutExportPrototype(): Promise<{
  mesh: {
    positions: Float32Array;
    normals: Float32Array;
    indices: Uint32Array;
  };
  step?: Uint8Array;
}> {
  if (isOpenCascadeReady()) {
    try {
      const { buildPeanutSolid } = await import("./buildBaseplateSolid.js");
      const built = await buildPeanutSolid();
      if (!built.mesh) {
        throw new Error("OpenCascade peanut produced no mesh");
      }
      return { mesh: built.mesh, step: built.step };
    } catch {
      // Fall through to the triangle-mesh peanut.
    }
  }
  return { mesh: buildPeanutMesh() };
}

function segmentLabel(
  featureId: string,
  segment: { id: string; tileRow: number; tileCol: number; unitsX: number; unitsY: number },
): { id: string; label: string } {
  return {
    id: `${featureId}-${segment.id}`,
    label: `segment-${segment.tileRow}-${segment.tileCol}-${segment.unitsX}x${segment.unitsY}`,
  };
}

function meshParamsForSegment(
  document: StudioDocument,
  feature: {
    magnets?: boolean;
    screws?: boolean;
    ultralight?: boolean;
    interconnects?: boolean;
  },
  segment: { unitsX: number; unitsY: number },
  spacers: ReturnType<typeof spacersForSegment>,
): BaseplateMeshParams {
  return {
    columns: segment.unitsX,
    rows: segment.unitsY,
    profile: document.gridfinity,
    magnets: feature.magnets,
    screws: feature.screws,
    ultralight: feature.ultralight,
    interconnects: feature.interconnects,
    spacers,
  };
}

/** Evaluate baseplate features into triangle meshes (sync). */
export function evaluateDocumentMeshes(
  document: StudioDocument,
  options?: MeshEvaluateOptions,
): EvaluationResult {
  const meshPreview: MeshPreview[] = [];
  const diagnostics: EvaluationResult["diagnostics"] = [];
  const result: EvaluationResult = {
    solids: [],
    curves: [],
    diagnostics,
    meshPreview,
  };

  if (!options?.skipBaseplates) {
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
          const local = buildBaseplateMesh(
            meshParamsForSegment(document, feature, segment, spacers),
          );
          const origin = segmentAssemblyOriginMm(
            plan,
            segment,
            document.gridfinity,
            plateSpacers,
          );
          const meta = segmentLabel(feature.id, segment);
          meshPreview.push(
            toPreview(translateMesh(local, origin.x, origin.y), {
              ...meta,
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

        if (feature.interconnects) {
          notePeanutKeys(result, feature.id, peanutSlotTotal);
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
  }

  if (!options?.skipInserts) {
    for (const raw of document.features) {
      if (raw.kind !== "binShell") {
        continue;
      }
      try {
        const plan = splitBaseplatePlan({
          unitsX: raw.unitsX,
          unitsY: raw.unitsY,
          buildPlateWidthMm: raw.buildPlateWidthMm ?? 250,
          buildPlateDepthMm: raw.buildPlateDepthMm ?? 250,
          splitToBuildPlate: raw.splitToBuildPlate === true,
          profile: document.gridfinity,
        });
        const allPockets = pocketsFromDocument(document, raw);
        const allTopLabels = topLabelsFromDocument(document, raw);
        for (const segment of plan.segments) {
          const pockets = pocketsForInsertSegment(
            allPockets,
            segment,
            document.gridfinity,
          );
          const topLabels = topLabelsForInsertSegment(
            allTopLabels,
            segment,
            document.gridfinity,
          );
          const mesh = buildInsertMesh({
            unitsX: segment.unitsX,
            unitsY: segment.unitsY,
            heightUnits: raw.heightUnits,
            profile: document.gridfinity,
            magnets: raw.magnets === true,
            screws: raw.screws === true,
            labelSlot: raw.labelSlot === true,
            labelStyle: (raw.labelStyle === "printed" ? "printed" : "tape12") as
              "tape12" | "printed",
            labelLengthMm:
              typeof raw.labelLengthMm === "number" ? raw.labelLengthMm : 0,
            frontSide: raw.frontSide ?? "south",
            fingerScoop: raw.fingerScoop === true,
            fingerScoopSide: raw.fingerScoopSide ?? undefined,
            fingerScoopLengthMm:
              typeof raw.fingerScoopLengthMm === "number"
                ? raw.fingerScoopLengthMm
                : 0,
            fingerScoopOffsetMm:
              typeof raw.fingerScoopOffsetMm === "number"
                ? raw.fingerScoopOffsetMm
                : 0,
            fingerScoopRadiusMm:
              typeof raw.fingerScoopRadiusMm === "number"
                ? raw.fingerScoopRadiusMm
                : undefined,
            tray: true,
            wallThicknessMm: raw.wallThicknessMm,
            interiorWallThicknessMm: raw.interiorWallThicknessMm,
            compartmentsX: raw.compartmentsX,
            compartmentsY: raw.compartmentsY,
            binStyle: raw.binStyle,
            pocketOffsetMm: raw.pocketOffsetMm,
            lipDesign: raw.lipDesign ?? "default",
            lipSides: lipSidesForSegment(plan, segment),
            pockets,
            topLabels,
          });
          const origin = segmentAssemblyOriginMm(
            plan,
            segment,
            document.gridfinity,
          );
          const multi = plan.segments.length > 1;
          const isPlainBin =
            pockets.length === 0 &&
            document.tools.length === 0 &&
            !document.features.some((f) => f.kind === "cavitySubtract");
          meshPreview.push(
            toPreview(translateMesh(mesh, origin.x, origin.y), {
              id: multi ? `${raw.id}-${segment.id}` : raw.id,
              label: multi
                ? `bin-${segment.unitsX}x${segment.unitsY}-r${segment.tileRow}c${segment.tileCol}`
                : isPlainBin
                  ? `bin-${raw.unitsX}x${raw.unitsY}x${raw.heightUnits}`
                  : `insert-${raw.unitsX}x${raw.unitsY}x${raw.heightUnits}`,
              role: isPlainBin ? "bin" : "insert",
            }),
          );
        }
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
    !options?.skipInserts &&
    !options?.skipBaseplates
  ) {
    diagnostics.push({
      message: "No meshable features in document",
      severity: "warning",
    });
  }

  return result;
}

/** OpenCascade rebuild used at download time. Preview uses triangle meshes. */
export async function exportDocumentSolids(
  document: StudioDocument,
  options?: {
    mesh?: boolean;
    step?: boolean;
    onProgress?: (progress: { label: string; fraction: number }) => void;
  },
): Promise<EvaluationResult> {
  const result: EvaluationResult = {
    solids: [],
    curves: [],
    diagnostics: [],
    meshPreview: [],
  };
  const wantMesh = options?.mesh === true;
  const wantStep = options?.step ?? !wantMesh;
  if (!wantMesh && !wantStep) {
    return result;
  }
  if (!isOpenCascadeReady()) {
    return result;
  }
  const { buildBaseplateSolid } = await import("./buildBaseplateSolid.js");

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
      const total = plan.segments.length;

      for (const [index, segment] of plan.segments.entries()) {
        options?.onProgress?.({
          label:
            total > 1
              ? `Building segment ${index + 1} of ${total}…`
              : wantMesh
                ? "Tessellating the solid…"
                : "Writing the STEP solid…",
          fraction: index / Math.max(total, 1),
        });
        const spacers = spacersForSegment(plan, segment, plateSpacers);
        const params = meshParamsForSegment(document, feature, segment, spacers);
        const origin = segmentAssemblyOriginMm(
          plan,
          segment,
          document.gridfinity,
          plateSpacers,
        );
        const meta = segmentLabel(feature.id, segment);
        try {
          const built = await buildBaseplateSolid(params, {
            mesh: wantMesh,
            step: wantStep,
          });
          if (wantMesh && built.mesh) {
            result.meshPreview.push(
              toPreview(translateMesh(built.mesh, origin.x, origin.y), {
                ...meta,
                role: "baseplate-segment",
              }),
            );
          }
          if (wantStep && built.step) {
            result.solids.push({
              ...meta,
              role: "baseplate-segment",
              step: built.step,
            });
          }
          result.diagnostics.push(...built.diagnostics);
        } catch (error) {
          result.diagnostics.push({
            message:
              error instanceof Error
                ? `OpenCascade export failed (${error.message}).`
                : "OpenCascade export failed.",
            severity: "warning",
          });
        }
        options?.onProgress?.({
          label:
            total > 1
              ? `Built segment ${index + 1} of ${total}`
              : wantMesh
                ? "Solid tessellated"
                : "STEP solid ready",
          fraction: (index + 1) / Math.max(total, 1),
        });
      }
    } catch (error) {
      result.diagnostics.push({
        message:
          error instanceof Error
            ? error.message
            : "Failed to export baseplate solids",
        severity: "error",
      });
    }
  }
  return result;
}

async function appendOpenCascadeInserts(
  document: StudioDocument,
  result: EvaluationResult,
): Promise<void> {
  for (const raw of document.features) {
    if (raw.kind !== "binShell") {
      continue;
    }
    const plan = splitBaseplatePlan({
      unitsX: raw.unitsX,
      unitsY: raw.unitsY,
      buildPlateWidthMm: raw.buildPlateWidthMm ?? 250,
      buildPlateDepthMm: raw.buildPlateDepthMm ?? 250,
      splitToBuildPlate: raw.splitToBuildPlate === true,
      profile: document.gridfinity,
    });
    const allPockets = pocketsFromDocument(document, raw);
    const allTopLabels = topLabelsFromDocument(document, raw);
    const multi = plan.segments.length > 1;
    for (const segment of plan.segments) {
      const pockets = pocketsForInsertSegment(
        allPockets,
        segment,
        document.gridfinity,
      );
      const topLabels = topLabelsForInsertSegment(
        allTopLabels,
        segment,
        document.gridfinity,
      );
      const isPlainBin =
        allPockets.length === 0 &&
        allTopLabels.length === 0 &&
        document.tools.length === 0 &&
        !document.features.some((f) => f.kind === "cavitySubtract");
      const role = isPlainBin ? ("bin" as const) : ("insert" as const);
      const label = multi
        ? `${role}-${segment.unitsX}x${segment.unitsY}-r${segment.tileRow}c${segment.tileCol}`
        : `${role}-${raw.unitsX}x${raw.unitsY}x${raw.heightUnits}`;
      const id = multi ? `${raw.id}-${segment.id}` : raw.id;
      const params = {
        unitsX: segment.unitsX,
        unitsY: segment.unitsY,
        heightUnits: raw.heightUnits,
        profile: document.gridfinity,
        magnets: raw.magnets === true,
        screws: raw.screws === true,
        labelSlot: raw.labelSlot === true,
        labelStyle: (raw.labelStyle === "printed" ? "printed" : "tape12") as
          "tape12" | "printed",
        labelLengthMm:
          typeof raw.labelLengthMm === "number" ? raw.labelLengthMm : 0,
        frontSide: raw.frontSide ?? "south",
        fingerScoop: raw.fingerScoop === true,
        fingerScoopSide: raw.fingerScoopSide ?? undefined,
        fingerScoopLengthMm:
          typeof raw.fingerScoopLengthMm === "number"
            ? raw.fingerScoopLengthMm
            : 0,
        fingerScoopOffsetMm:
          typeof raw.fingerScoopOffsetMm === "number"
            ? raw.fingerScoopOffsetMm
            : 0,
        fingerScoopRadiusMm:
          typeof raw.fingerScoopRadiusMm === "number"
            ? raw.fingerScoopRadiusMm
            : undefined,
        tray: true as const,
        wallThicknessMm: raw.wallThicknessMm,
        interiorWallThicknessMm: raw.interiorWallThicknessMm,
        compartmentsX: raw.compartmentsX,
        compartmentsY: raw.compartmentsY,
        binStyle: raw.binStyle,
        pocketOffsetMm: raw.pocketOffsetMm,
        lipDesign: raw.lipDesign ?? "default",
        lipSides: lipSidesForSegment(plan, segment),
        pockets,
        topLabels,
      };
      const origin = segmentAssemblyOriginMm(
        plan,
        segment,
        document.gridfinity,
      );
      try {
        const { buildInsertSolid } = await import("../insert/buildInsertSolid.js");
        const built = await buildInsertSolid(params);
        result.meshPreview.push(
          toPreview(translateMesh(built.mesh, origin.x, origin.y), {
            id,
            label,
            role,
          }),
        );
        result.solids.push({
          id,
          label,
          role,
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
            toPreview(translateMesh(mesh, origin.x, origin.y), {
              id,
              label,
              role,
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
  }
  if (result.meshPreview.length === 0 && result.diagnostics.length === 0) {
    result.diagnostics.push({
      message: "No meshable features in document",
      severity: "warning",
    });
  }
}

/**
 * Viewport path: triangle meshes for baseplates.
 * Inserts still use OpenCascade when WASM is loaded. Baseplate STEP is
 * rebuilt at export via {@link exportDocumentSolids}.
 */
export async function evaluateDocument(
  document: StudioDocument,
): Promise<EvaluationResult> {
  const hasTopText = document.tools.some((tool) => tool.builtinShape === "topText");
  if (hasTopText) {
    try {
      const { ensureTopTextFont } = await import("../insert/topTextFont.js");
      await ensureTopTextFont();
    } catch {
      // Mesh/solid paths degrade to approximate bounds if the font is missing.
    }
  }
  const hasInserts = document.features.some((feature) => feature.kind === "binShell");
  if (!hasInserts || !isOpenCascadeReady()) {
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

  cancel(): void {}

  async withExportParts(
    evaluation: EvaluationResult,
    options?: ExportPartsOptions,
  ): Promise<EvaluationResult> {
    options?.onProgress?.({
      label: "Preparing export parts…",
      fraction: 0.4,
    });
    const next = withPeanutKeys(
      evaluation,
      await buildPeanutExportPrototype(),
    );
    options?.onProgress?.({ label: "Packing the download…", fraction: 0.95 });
    return next;
  }
}
