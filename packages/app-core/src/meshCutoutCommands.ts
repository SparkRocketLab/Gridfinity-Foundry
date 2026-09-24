import type {
  AssetRef,
  MeshBoundsMm,
  MeshCutoutMode,
  MeshLayoutFace,
  Tool,
  Vec2,
} from "@gridfinity-studio/document";
import {
  createEntityId,
  identityTransform2D,
  offsetPolygon,
} from "@gridfinity-studio/document";
import {
  isMeshTool,
  meshBoundsForLayoutFace,
  meshFootprintPolygon,
  meshPocketDepthMm,
  normalizeMeshCutoutMode,
  normalizeMeshLayoutFace,
  traceOffsetMm,
} from "@gridfinity-studio/gridfinity";
import type { Command } from "./command.js";
import {
  applyInsertHeight,
  applyTraceOffset,
  nextShapeName,
  syncCavitiesCommand,
  withShapePlacement,
} from "./insert/helpers.js";
import { prepareInsertLayoutCommand } from "./insert/layoutCommands.js";
import { upsertAssetCommand } from "./insert/photoCommands.js";
import { upsertToolCommand } from "./insert/toolCommands.js";

export type AddMeshToolOptions = {
  asset: AssetRef;
  bounds: MeshBoundsMm;
  name?: string;
  clearanceMm?: number;
  toolId?: string;
  layoutFace?: MeshLayoutFace;
  cutoutMode?: MeshCutoutMode;
  /** World-space outline points centered at origin (before clearance inflate). */
  silhouettePoints?: Vec2[];
};

function outlineFromSilhouette(
  id: string,
  points: Vec2[] | undefined,
  footprint: { sizeX: number; sizeY: number },
  clearanceMm: number,
): Tool["outlines"][number] {
  if (points && points.length >= 3) {
    const grown =
      clearanceMm > 1e-6 ? offsetPolygon(points, clearanceMm) : points;
    return { id, points: grown.length >= 3 ? grown : points };
  }
  return meshFootprintPolygon(id, footprint, clearanceMm);
}

function meshToolFromOptions(options: AddMeshToolOptions): Tool {
  const clearanceMm = options.clearanceMm ?? traceOffsetMm("small");
  const id = options.toolId ?? createEntityId("mesh");
  const name =
    options.name ??
    (options.asset.kind === "step" ? "STEP model" : "STL model");
  const face = normalizeMeshLayoutFace(options.layoutFace);
  const cutoutMode = normalizeMeshCutoutMode(options.cutoutMode);
  const layoutBounds = meshBoundsForLayoutFace(options.bounds, face);
  const silhouette =
    options.silhouettePoints && options.silhouettePoints.length >= 3
      ? options.silhouettePoints
      : undefined;
  return {
    id,
    name,
    outlines: [
      outlineFromSilhouette(
        `mesh-foot-${id}`,
        silhouette,
        layoutBounds,
        clearanceMm,
      ),
    ],
    transform: identityTransform2D(),
    depthProfile: {
      kind: "constant",
      depthMm: meshPocketDepthMm(layoutBounds.sizeZ, clearanceMm),
    },
    sourceAssetId: options.asset.id,
    clearanceMm,
    outlineSpace: "world",
    meshBoundsMm: options.bounds,
    meshLayoutFace: face,
    meshCutoutMode: cutoutMode,
    meshSilhouetteMm: silhouette,
  };
}

/** Replace document tools with a single mesh cutout from an uploaded CAD file. */
export function addMeshToolCommand(options: AddMeshToolOptions): Command {
  const tool = meshToolFromOptions(options);
  return {
    id: `add-mesh-${tool.id}`,
    type: "AddMeshTool",
    label: `Add ${tool.name}`,
    apply: (doc) => {
      const withAsset = upsertAssetCommand(options.asset).apply({
        ...doc,
        // One mesh tool per session for v1.
        tools: [],
        arrangements: doc.arrangements.map((arr) => ({
          ...arr,
          placements: [],
          clearanceMm: tool.clearanceMm ?? arr.clearanceMm,
        })),
        features: doc.features.filter((f) => f.kind !== "cavitySubtract"),
        assets: doc.assets.filter(
          (a) => a.kind !== "stl" && a.kind !== "step",
        ),
      });
      const withTool = upsertToolCommand(tool).apply(withAsset);
      const placed = withShapePlacement(withTool, tool);
      return syncCavitiesCommand().apply(applyInsertHeight(placed));
    },
    invert: (doc) => doc,
  };
}

export function setMeshClearanceCommand(clearanceMm: number): Command {
  const offsetMm = Math.max(0, clearanceMm);
  return {
    id: `mesh-clearance-${offsetMm}`,
    type: "SetMeshClearance",
    label: "Set mesh clearance",
    apply: (doc) => {
      const withOffset = applyTraceOffset(doc, offsetMm);
      const updated = {
        ...withOffset,
        tools: withOffset.tools.map((tool) => {
          if (!isMeshTool(tool) || !tool.meshBoundsMm) {
            return tool;
          }
          const face = normalizeMeshLayoutFace(tool.meshLayoutFace);
          const layoutBounds = meshBoundsForLayoutFace(
            tool.meshBoundsMm,
            face,
          );
          return {
            ...tool,
            clearanceMm: offsetMm,
            meshLayoutFace: face,
            meshCutoutMode: normalizeMeshCutoutMode(tool.meshCutoutMode),
            outlines: [
              outlineFromSilhouette(
                tool.outlines[0]?.id ?? `mesh-foot-${tool.id}`,
                tool.meshSilhouetteMm,
                layoutBounds,
                offsetMm,
              ),
            ],
            depthProfile: {
              kind: "constant" as const,
              depthMm: meshPocketDepthMm(layoutBounds.sizeZ, offsetMm),
            },
          };
        }),
      };
      return applyInsertHeight(updated);
    },
    invert: (doc) => doc,
  };
}

export type SetMeshLayoutFaceOptions = {
  face: MeshLayoutFace;
  /** Raw silhouette (before clearance), centered at origin. */
  silhouettePoints?: Vec2[];
};

export function setMeshLayoutFaceCommand(
  options: SetMeshLayoutFaceOptions,
): Command {
  const face = normalizeMeshLayoutFace(options.face);
  return {
    id: `mesh-face-${face}-${Date.now()}`,
    type: "SetMeshLayoutFace",
    label: `Orient mesh ${face}`,
    apply: (doc) => {
      const updated = {
        ...doc,
        tools: doc.tools.map((tool) => {
          if (!isMeshTool(tool) || !tool.meshBoundsMm) {
            return tool;
          }
          const clearanceMm = Math.max(0, tool.clearanceMm ?? 0);
          const layoutBounds = meshBoundsForLayoutFace(
            tool.meshBoundsMm,
            face,
          );
          const silhouette =
            options.silhouettePoints && options.silhouettePoints.length >= 3
              ? options.silhouettePoints
              : undefined;
          return {
            ...tool,
            meshLayoutFace: face,
            meshSilhouetteMm: silhouette,
            outlines: [
              outlineFromSilhouette(
                tool.outlines[0]?.id ?? `mesh-foot-${tool.id}`,
                silhouette,
                layoutBounds,
                clearanceMm,
              ),
            ],
            depthProfile: {
              kind: "constant" as const,
              depthMm: meshPocketDepthMm(layoutBounds.sizeZ, clearanceMm),
            },
          };
        }),
      };
      return prepareMeshCutoutLayoutCommand({
        clearanceMm: updated.arrangements[0]?.clearanceMm,
      }).apply(applyInsertHeight(updated));
    },
    invert: (doc) => doc,
  };
}

export function setMeshCutoutModeCommand(mode: MeshCutoutMode): Command {
  const cutoutMode = normalizeMeshCutoutMode(mode);
  return {
    id: `mesh-cutout-mode-${cutoutMode}-${Date.now()}`,
    type: "SetMeshCutoutMode",
    label: cutoutMode === "2d" ? "Use 2D cutout" : "Use 3D cutout",
    apply: (doc) => {
      const updated = {
        ...doc,
        tools: doc.tools.map((tool) => {
          if (!isMeshTool(tool)) {
            return tool;
          }
          return { ...tool, meshCutoutMode: cutoutMode };
        }),
      };
      return applyInsertHeight(updated);
    },
    invert: (doc) => doc,
  };
}

export function prepareMeshCutoutLayoutCommand(options?: {
  clearanceMm?: number;
}): Command {
  return {
    id: `prepare-mesh-layout-${Date.now()}`,
    type: "PrepareMeshCutoutLayout",
    label: "Layout mesh on bin",
    apply: (doc) => {
      const clearanceMm =
        options?.clearanceMm ??
        doc.arrangements[0]?.clearanceMm ??
        traceOffsetMm("small");
      const arrangementId =
        doc.arrangements.find((arr) => arr.id === "mesh-layout")?.id ??
        doc.arrangements[0]?.id ??
        "mesh-layout";
      const ensured =
        doc.arrangements.some((arr) => arr.id === arrangementId)
          ? doc
          : {
              ...doc,
              arrangements: [
                ...doc.arrangements,
                {
                  id: arrangementId,
                  name: "Layout",
                  placements: [],
                  clearanceMm,
                },
              ],
            };
      return prepareInsertLayoutCommand({
        arrangementId,
        clearanceMm,
      }).apply(ensured);
    },
    invert: (doc) => doc,
  };
}

export function defaultMeshToolName(
  tools: Tool[],
  fileName: string,
): string {
  const base = fileName.replace(/\.(stl|step|stp)$/i, "").trim() || "Model";
  return nextShapeName(tools, base);
}
