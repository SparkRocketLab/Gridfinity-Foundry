import type {
  ArrangementPlacement,
  AssetRef,
  Calibration,
  DepthProfile,
  Feature,
  Measurement,
  Polygon,
  StudioDocument,
  Tool,
  Transform2D,
} from "@gridfinity-studio/document";
import {
  createEntityId,
  toolInWorldSpace,
} from "@gridfinity-studio/document";
import {
  buildBinShellFeature,
  buildCavitySubtractFeature,
  clampUnitCount,
  footprintMm,
  INSERT_POCKET_DEPTH_DEFAULT_MM,
  INSERT_POCKET_OFFSET_DEFAULT_MM,
  clampInsertHeightUnits,
  insertHeightFromPocketing,
  maxPocketDepthMm,
  traceOffsetMm,
  type TraceOffsetLevel,
} from "@gridfinity-studio/gridfinity";
import { binUnitsForLayout, centerShiftForLayout, optimizeLayout, smallestPackedBin } from "@gridfinity-studio/packing";
import type { Command } from "./command.js";

export function upsertAssetCommand(asset: AssetRef): Command {
  return {
    id: `upsert-asset-${asset.id}`,
    type: "UpsertAsset",
    label: "Add photo",
    apply: (doc) => ({
      ...doc,
      assets: [...doc.assets.filter((a) => a.id !== asset.id), asset],
    }),
    invert: (doc) => doc,
  };
}

export function upsertCalibrationCommand(calibration: Calibration): Command {
  return {
    id: `upsert-cal-${calibration.id}`,
    type: "UpsertCalibration",
    label: "Calibrate photo",
    apply: (doc) => ({
      ...doc,
      calibrations: [
        ...doc.calibrations.filter(
          (c) => c.id !== calibration.id && c.assetId !== calibration.assetId,
        ),
        calibration,
      ],
    }),
    invert: (doc) => doc,
  };
}

export function upsertMeasurementCommand(measurement: Measurement): Command {
  return {
    id: `upsert-meas-${measurement.id}`,
    type: "UpsertMeasurement",
    label: measurement.label ?? "Add measurement",
    apply: (doc) => ({
      ...doc,
      measurements: [
        ...doc.measurements.filter((m) => m.id !== measurement.id),
        measurement,
      ],
    }),
    invert: (doc) => doc,
  };
}

export function deleteMeasurementCommand(id: string): Command {
  return {
    id: `del-meas-${id}`,
    type: "DeleteMeasurement",
    label: "Delete measurement",
    apply: (doc) => ({
      ...doc,
      measurements: doc.measurements.filter((m) => m.id !== id),
    }),
    invert: (doc) => doc,
  };
}

export function upsertToolCommand(tool: Tool): Command {
  return {
    id: `upsert-tool-${tool.id}`,
    type: "UpsertTool",
    label: `Tool ${tool.name}`,
    apply: (doc) => ({
      ...doc,
      tools: [...doc.tools.filter((t) => t.id !== tool.id), tool],
    }),
    invert: (doc) => doc,
  };
}

export function deleteToolCommand(toolId: string): Command {
  return {
    id: `del-tool-${toolId}`,
    type: "DeleteTool",
    label: "Delete tool",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.filter((t) => t.id !== toolId),
      arrangements: doc.arrangements.map((arr) => ({
        ...arr,
        placements: arr.placements.filter((p) => p.toolId !== toolId),
      })),
      features: doc.features.filter(
        (f) => !(f.kind === "cavitySubtract" && f.toolId === toolId),
      ),
    }),
    invert: (doc) => doc,
  };
}

export function setToolTransformCommand(
  toolId: string,
  transform: Transform2D,
): Command {
  return {
    id: `tool-xf-${toolId}`,
    type: "SetToolTransform",
    label: "Move tool",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((t) => (t.id === toolId ? { ...t, transform } : t)),
      arrangements: doc.arrangements.map((arr) => ({
        ...arr,
        placements: arr.placements.map((p) =>
          p.toolId === toolId ? { ...p, transform } : p,
        ),
      })),
    }),
    invert: (doc) => doc,
  };
}

export function setToolNameCommand(toolId: string, name: string): Command {
  return {
    id: `tool-name-${toolId}`,
    type: "SetToolName",
    label: "Rename tool",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((t) => (t.id === toolId ? { ...t, name } : t)),
    }),
    invert: (doc) => doc,
  };
}

export function setToolDepthCommand(
  toolId: string,
  profile: DepthProfile,
): Command {
  return {
    id: `tool-depth-${toolId}`,
    type: "SetToolDepth",
    label: "Set pocket depth",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((t) =>
        t.id === toolId ? { ...t, depthProfile: profile } : t,
      ),
    }),
    invert: (doc) => doc,
  };
}

export function setToolClearanceCommand(
  toolId: string,
  clearanceMm: number,
): Command {
  return {
    id: `tool-clr-${toolId}`,
    type: "SetToolClearance",
    label: "Set clearance",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((t) =>
        t.id === toolId ? { ...t, clearanceMm } : t,
      ),
    }),
    invert: (doc) => doc,
  };
}

export function setToolOutlinesCommand(
  toolId: string,
  outlines: Polygon[],
): Command {
  return {
    id: `tool-out-${toolId}`,
    type: "SetToolOutlines",
    label: "Edit outline",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((t) => (t.id === toolId ? { ...t, outlines } : t)),
    }),
    invert: (doc) => doc,
  };
}

export function duplicateToolCommand(toolId: string): Command {
  return {
    id: `dup-tool-${toolId}-${Date.now()}`,
    type: "DuplicateTool",
    label: "Duplicate tool",
    apply: (doc) => {
      const src = doc.tools.find((t) => t.id === toolId);
      if (!src) {
        return doc;
      }
      const copy: Tool = {
        ...src,
        id: createEntityId("tool"),
        name: `${src.name} copy`,
        transform: {
          ...src.transform,
          translation: {
            x: src.transform.translation.x + 8,
            y: src.transform.translation.y + 8,
          },
        },
        outlines: src.outlines.map((o) => ({
          ...o,
          id: createEntityId("poly"),
          points: o.points.map((p) => ({ ...p })),
        })),
      };
      return { ...doc, tools: [...doc.tools, copy] };
    },
    invert: (doc) => doc,
  };
}

export function mirrorToolCommand(toolId: string): Command {
  return {
    id: `mirror-tool-${toolId}`,
    type: "MirrorTool",
    label: "Mirror tool",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((t) =>
        t.id === toolId
          ? {
              ...t,
              transform: { ...t.transform, mirrored: !t.transform.mirrored },
            }
          : t,
      ),
    }),
    invert: (doc) => doc,
  };
}

export function rotateToolCommand(toolId: string, deltaDeg: number): Command {
  return {
    id: `rot-tool-${toolId}-${deltaDeg}`,
    type: "RotateTool",
    label: `Rotate ${deltaDeg}°`,
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((t) =>
        t.id === toolId
          ? {
              ...t,
              transform: {
                ...t.transform,
                rotationDeg: t.transform.rotationDeg + deltaDeg,
              },
            }
          : t,
      ),
    }),
    invert: (doc) => doc,
  };
}

export function scaleToolCommand(toolId: string, factor: number): Command {
  return {
    id: `scale-tool-${toolId}`,
    type: "ScaleTool",
    label: "Scale tool",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((t) =>
        t.id === toolId
          ? {
              ...t,
              transform: {
                ...t.transform,
                scale: {
                  x: t.transform.scale.x * factor,
                  y: t.transform.scale.y * factor,
                },
              },
            }
          : t,
      ),
    }),
    invert: (doc) => doc,
  };
}

export type ConfigureBinShellOptions = {
  id?: string;
  unitsX: number;
  unitsY: number;
  heightUnits: number;
  wallThicknessMm?: number;
  pocketOffsetMm?: number;
};

export function configureBinShellCommand(
  options: ConfigureBinShellOptions,
): Command {
  const unitsX = clampUnitCount(options.unitsX);
  const unitsY = clampUnitCount(options.unitsY);
  const heightUnits = clampInsertHeightUnits(options.heightUnits, 20);
  return {
    id: `cfg-bin-${Date.now()}`,
    type: "ConfigureBinShell",
    label: `Bin ${unitsX}×${unitsY}×${heightUnits}`,
    apply: (doc) => {
      const existing = doc.features.find((f) => f.kind === "binShell");
      const feature = buildBinShellFeature({
        id: options.id ?? existing?.id ?? "insert-bin",
        unitsX,
        unitsY,
        heightUnits,
        magnets: false,
        stackingLip: true,
        wallThicknessMm:
          options.wallThicknessMm ??
          (existing?.kind === "binShell" ? existing.wallThicknessMm : undefined),
        pocketOffsetMm:
          options.pocketOffsetMm ??
          (existing?.kind === "binShell"
            ? existing.pocketOffsetMm
            : INSERT_POCKET_OFFSET_DEFAULT_MM),
      });
      const features: Feature[] = [
        feature,
        ...doc.features.filter((f) => f.kind !== "binShell"),
      ];
      return { ...doc, features };
    },
    invert: (doc) => doc,
  };
}

export function setArrangementPlacementsCommand(
  arrangementId: string,
  placements: ArrangementPlacement[],
): Command {
  return {
    id: `arr-place-${arrangementId}`,
    type: "SetArrangementPlacements",
    label: "Update layout",
    apply: (doc) => ({
      ...doc,
      arrangements: doc.arrangements.map((arr) =>
        arr.id === arrangementId ? { ...arr, placements } : arr,
      ),
      tools: doc.tools.map((tool) => {
        const p = placements.find((pl) => pl.toolId === tool.id);
        return p ? { ...tool, transform: p.transform } : tool;
      }),
    }),
    invert: (doc) => doc,
  };
}

export function syncCavitiesCommand(): Command {
  return {
    id: `sync-cavities-${Date.now()}`,
    type: "SyncCavities",
    label: "Sync cavities",
    apply: (doc) => {
      const bin = doc.features.find((f) => f.kind === "binShell");
      if (!bin) {
        return doc;
      }
      const arrangement = doc.arrangements[0];
      const toolIds = arrangement
        ? arrangement.placements.map((p) => p.toolId)
        : doc.tools.map((t) => t.id);
      const unique = [...new Set(toolIds.length > 0 ? toolIds : doc.tools.map((t) => t.id))];
      const cavities: Feature[] = unique.map((toolId) =>
        buildCavitySubtractFeature({
          id: `cavity-${toolId}`,
          parentFeatureId: bin.id,
          toolId,
        }),
      );
      return {
        ...doc,
        features: [
          ...doc.features.filter((f) => f.kind !== "cavitySubtract"),
          ...cavities,
        ],
      };
    },
    invert: (doc) => doc,
  };
}

export function optimizeLayoutCommand(options: {
  arrangementId: string;
  bounds: { widthMm: number; depthMm: number };
  clearanceMm: number;
}): Command {
  return {
    id: `pack-${Date.now()}`,
    type: "OptimizeLayout",
    label: "Auto-place tools",
    apply: (doc) => {
      const result = optimizeLayout({
        tools: doc.tools.map((tool) =>
          toolInWorldSpace(tool, doc.calibrations),
        ),
        bounds: options.bounds,
        clearanceMm: options.clearanceMm,
      });
      const next: StudioDocument = {
        ...doc,
        arrangements: doc.arrangements.map((arr) =>
          arr.id === options.arrangementId
            ? {
                ...arr,
                placements: result.placements,
                clearanceMm: options.clearanceMm,
              }
            : arr,
        ),
        tools: doc.tools.map((tool) => {
          const p = result.placements.find((pl) => pl.toolId === tool.id);
          return p ? { ...tool, transform: p.transform } : tool;
        }),
      };
      return syncCavitiesCommand().apply(next);
    },
    invert: (doc) => doc,
  };
}

const PACK_GAP_MM = 1;

function binInnerBounds(doc: StudioDocument, wallThicknessMm: number) {
  return (unitsX: number, unitsY: number) => {
    const outer = footprintMm(unitsX, unitsY, doc.gridfinity);
    return {
      widthMm: Math.max(8, outer.widthMm - 2 * wallThicknessMm),
      depthMm: Math.max(8, outer.depthMm - 2 * wallThicknessMm),
    };
  };
}

function shiftLayout(
  doc: StudioDocument,
  shift: { x: number; y: number },
): StudioDocument {
  if (Math.abs(shift.x) < 1e-6 && Math.abs(shift.y) < 1e-6) {
    return doc;
  }
  const move = (transform: Transform2D): Transform2D => ({
    ...transform,
    translation: {
      x: transform.translation.x + shift.x,
      y: transform.translation.y + shift.y,
    },
  });
  return {
    ...doc,
    tools: doc.tools.map((tool) => ({
      ...tool,
      transform: move(tool.transform),
    })),
    arrangements: doc.arrangements.map((arr) => ({
      ...arr,
      placements: arr.placements.map((p) => ({
        ...p,
        transform: move(p.transform),
      })),
    })),
  };
}

function applyTraceOffset(
  doc: StudioDocument,
  offsetMm: number,
): StudioDocument {
  return {
    ...doc,
    tools: doc.tools.map((tool) => ({ ...tool, clearanceMm: offsetMm })),
    arrangements: doc.arrangements.map((arr) => ({
      ...arr,
      clearanceMm: offsetMm,
    })),
  };
}

function applyInsertHeight(doc: StudioDocument): StudioDocument {
  const bin = doc.features.find((f) => f.kind === "binShell");
  if (!bin || bin.kind !== "binShell") {
    return doc;
  }
  const pocketOffsetMm =
    bin.pocketOffsetMm ?? INSERT_POCKET_OFFSET_DEFAULT_MM;
  const { heightUnits } = insertHeightFromPocketing(
    {
      pocketDepthMm: maxPocketDepthMm(doc.tools, INSERT_POCKET_DEPTH_DEFAULT_MM),
      pocketOffsetMm,
    },
    doc.gridfinity,
  );
  return configureBinShellCommand({
    id: bin.id,
    unitsX: bin.unitsX,
    unitsY: bin.unitsY,
    heightUnits,
    wallThicknessMm: bin.wallThicknessMm,
    pocketOffsetMm,
  }).apply(doc);
}

export function setAllToolsPocketDepthCommand(depthMm: number): Command {
  const nextDepth = Math.max(0.4, depthMm);
  return {
    id: `all-pocket-depth-${Date.now()}`,
    type: "SetAllToolsPocketDepth",
    label: "Set pocket depth",
    apply: (doc) =>
      applyInsertHeight({
        ...doc,
        tools: doc.tools.map((tool) => ({
          ...tool,
          depthProfile: { kind: "constant", depthMm: nextDepth },
        })),
      }),
    invert: (doc) => doc,
  };
}

export function setInsertPocketOffsetCommand(pocketOffsetMm: number): Command {
  const offset = Math.max(0, pocketOffsetMm);
  return {
    id: `pocket-offset-${Date.now()}`,
    type: "SetInsertPocketOffset",
    label: "Set pocket offset",
    apply: (doc) => {
      const bin = doc.features.find((f) => f.kind === "binShell");
      if (!bin || bin.kind !== "binShell") {
        return doc;
      }
      return applyInsertHeight(
        configureBinShellCommand({
          id: bin.id,
          unitsX: bin.unitsX,
          unitsY: bin.unitsY,
          heightUnits: bin.heightUnits,
          wallThicknessMm: bin.wallThicknessMm,
          pocketOffsetMm: offset,
        }).apply(doc),
      );
    },
    invert: (doc) => doc,
  };
}

export function setTraceOffsetCommand(level: TraceOffsetLevel): Command {
  const offsetMm = traceOffsetMm(level);
  return {
    id: `trace-offset-${level}`,
    type: "SetTraceOffset",
    label: `Trace offset ${level}`,
    apply: (doc) =>
      autosizeInsertBinCommand().apply(applyTraceOffset(doc, offsetMm)),
    invert: (doc) => doc,
  };
}

export function autosizeInsertBinCommand(): Command {
  return {
    id: `autosize-bin-${Date.now()}`,
    type: "AutosizeInsertBin",
    label: "Autosize bin",
    apply: (doc) => {
      const existing = doc.features.find((f) => f.kind === "binShell");
      if (!existing || existing.kind !== "binShell") {
        return doc;
      }
      const wallThicknessMm = existing.wallThicknessMm;
      const worldTools = doc.tools.map((tool) => {
        const world = toolInWorldSpace(tool, doc.calibrations);
        return { ...world, clearanceMm: tool.clearanceMm ?? 0 };
      });
      const sized = binUnitsForLayout({
        tools: worldTools,
        maxUnits: 12,
        boundsFor: binInnerBounds(doc, wallThicknessMm),
      });
      const shifted = shiftLayout(doc, sized.shift);
      const pocketOffsetMm =
        existing.pocketOffsetMm ?? INSERT_POCKET_OFFSET_DEFAULT_MM;
      const { heightUnits } = insertHeightFromPocketing(
        {
          pocketDepthMm: maxPocketDepthMm(
            shifted.tools,
            INSERT_POCKET_DEPTH_DEFAULT_MM,
          ),
          pocketOffsetMm,
        },
        doc.gridfinity,
      );
      return syncCavitiesCommand().apply(
        configureBinShellCommand({
          id: existing.id,
          unitsX: sized.unitsX,
          unitsY: sized.unitsY,
          heightUnits,
          wallThicknessMm,
          pocketOffsetMm,
        }).apply(shifted),
      );
    },
    invert: (doc) => doc,
  };
}

export function fitBinToToolsCommand(options: {
  gridSizeMm: number;
  wallThicknessMm: number;
}): Command {
  return prepareInsertLayoutCommand({
    arrangementId: "insert-layout",
    clearanceMm: traceOffsetMm("small"),
    wallThicknessMm: options.wallThicknessMm,
  });
}

export function prepareInsertLayoutCommand(options: {
  arrangementId: string;
  clearanceMm: number;
  wallThicknessMm?: number;
  pocketOffsetMm?: number;
}): Command {
  return {
    id: `prepare-layout-${Date.now()}`,
    type: "PrepareInsertLayout",
    label: "Layout tools on bin",
    apply: (doc) => {
      const existing = doc.features.find((f) => f.kind === "binShell");
      const wallThicknessMm =
        options.wallThicknessMm ??
        (existing?.kind === "binShell" ? existing.wallThicknessMm : 1);
      const pocketOffsetMm =
        options.pocketOffsetMm ??
        (existing?.kind === "binShell"
          ? existing.pocketOffsetMm
          : INSERT_POCKET_OFFSET_DEFAULT_MM) ??
        INSERT_POCKET_OFFSET_DEFAULT_MM;
      const offsetMm = options.clearanceMm;
      const worldTools = doc.tools.map((tool) => ({
        ...toolInWorldSpace(tool, doc.calibrations),
        clearanceMm: offsetMm,
      }));
      const packed = smallestPackedBin({
        tools: worldTools,
        clearanceMm: PACK_GAP_MM,
        maxUnits: 12,
        boundsFor: binInnerBounds(doc, wallThicknessMm),
      });
      const inner = binInnerBounds(doc, wallThicknessMm)(
        packed.unitsX,
        packed.unitsY,
      );
      const placed = worldTools.map((tool) => {
        const p = packed.placements.find((pl) => pl.toolId === tool.id);
        return p ? { ...tool, transform: p.transform } : tool;
      });
      const center = centerShiftForLayout(placed, inner);
      const placements = packed.placements.map((p) => ({
        ...p,
        transform: {
          ...p.transform,
          translation: {
            x: p.transform.translation.x + center.x,
            y: p.transform.translation.y + center.y,
          },
        },
      }));
      const { heightUnits } = insertHeightFromPocketing(
        {
          pocketDepthMm: maxPocketDepthMm(
            doc.tools,
            INSERT_POCKET_DEPTH_DEFAULT_MM,
          ),
          pocketOffsetMm,
        },
        doc.gridfinity,
      );
      const sized = configureBinShellCommand({
        id: existing?.id,
        unitsX: packed.unitsX,
        unitsY: packed.unitsY,
        heightUnits,
        wallThicknessMm,
        pocketOffsetMm,
      }).apply(doc);
      const next: StudioDocument = {
        ...sized,
        arrangements: sized.arrangements.map((arr) =>
          arr.id === options.arrangementId
            ? {
                ...arr,
                placements,
                clearanceMm: offsetMm,
              }
            : { ...arr, clearanceMm: offsetMm },
        ),
        tools: sized.tools.map((tool) => {
          const p = placements.find((pl) => pl.toolId === tool.id);
          return {
            ...tool,
            clearanceMm: offsetMm,
            transform: p ? p.transform : tool.transform,
          };
        }),
      };
      return syncCavitiesCommand().apply(next);
    },
    invert: (doc) => doc,
  };
}

export function replaceDocumentCommand(next: StudioDocument): Command {
  return {
    id: `replace-doc-${Date.now()}`,
    type: "ReplaceDocument",
    label: "Load document",
    apply: () => next,
    invert: (doc) => doc,
  };
}
