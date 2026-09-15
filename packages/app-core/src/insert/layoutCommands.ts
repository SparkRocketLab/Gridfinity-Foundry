import type {
  ArrangementPlacement,
  LipDesign,
  StudioDocument,
} from "@gridfinity-studio/document";
import {
  DEFAULT_GRIDFINITY_PROFILE,
  toolInWorldSpace,
} from "@gridfinity-studio/document";
import {
  INSERT_POCKET_DEPTH_DEFAULT_MM,
  INSERT_POCKET_OFFSET_DEFAULT_MM,
  clampBuildPlateMm,
  clampGridSizeMm,
  clampUnitCount,
  fingerNotchDepthMm,
  insertHeightFromPocketing,
  isLayoutAccessory,
  isTopText,
  maxPocketDepthMm,
  pocketDepthFromProfile,
  traceOffsetMm,
  type TraceOffsetLevel,
} from "@gridfinity-studio/gridfinity";
import {
  binShellFeature,
  configureBinShellCommand,
  normalizeLipDesign,
  patchBinShell,
} from "../binCommands.js";
import type { Command } from "../command.js";
import {
  binUnitsForLayout,
  centerShiftForLayout,
  optimizeLayout,
  smallestPackedBin,
} from "../packing.js";
import {
  PACK_GAP_MM,
  applyInsertHeight,
  applyTraceOffset,
  binInnerBounds,
  layoutInsetMm,
  layoutOriginOffsetMm,
  shiftLayout,
  syncCavitiesCommand,
} from "./helpers.js";

export function setInsertLipDesignCommand(lipDesign: LipDesign): Command {
  const next = normalizeLipDesign(lipDesign);
  return {
    id: `lip-design-${Date.now()}`,
    type: "SetInsertLipDesign",
    label: next === "default" ? "Lip design: Default" : "Lip design: None",
    apply: (doc) => {
      const bin = binShellFeature(doc);
      if (!bin) {
        return doc;
      }
      const updated = configureBinShellCommand({
        id: bin.id,
        lipDesign: next,
      }).apply(doc);
      const arrangement =
        updated.arrangements.find((arr) => arr.targetFeatureId === bin.id) ??
        updated.arrangements[0];
      const clearanceMm =
        arrangement?.clearanceMm ??
        updated.tools.find((tool) => !isLayoutAccessory(tool))?.clearanceMm ??
        traceOffsetMm("small");
      return prepareInsertLayoutCommand({
        arrangementId: arrangement?.id ?? "insert-layout",
        clearanceMm,
      }).apply(updated);
    },
    invert: (doc) => doc,
  };
}

export function setAllToolsPocketDepthCommand(depthMm: number): Command {
  const nextDepth = Math.max(0.4, depthMm);
  return {
    id: `all-pocket-depth-${Date.now()}`,
    type: "SetAllToolsPocketDepth",
    label: "Set pocket depth",
    apply: (doc) => {
      const layoutDepth = maxPocketDepthMm(
        doc.tools.filter((tool) => !isLayoutAccessory(tool)),
        INSERT_POCKET_DEPTH_DEFAULT_MM,
      );
      const defaultNotchDepth = fingerNotchDepthMm(layoutDepth);
      return applyInsertHeight({
        ...doc,
        tools: doc.tools.map((tool) => {
          if (isTopText(tool)) {
            return tool;
          }
          if (tool.builtinShape === "fingerNotch") {
            const current = pocketDepthFromProfile(
              tool.depthProfile,
              defaultNotchDepth,
            );
            const keepCustom = Math.abs(current - defaultNotchDepth) > 1e-6;
            return {
              ...tool,
              depthProfile: {
                kind: "constant",
                depthMm: keepCustom
                  ? current
                  : fingerNotchDepthMm(nextDepth),
              },
            };
          }
          return {
            ...tool,
            depthProfile: { kind: "constant", depthMm: nextDepth },
          };
        }),
      });
    },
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
      const bin = binShellFeature(doc);
      if (!bin) {
        return doc;
      }
      return applyInsertHeight(
        configureBinShellCommand({
          id: bin.id,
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
      const existing = binShellFeature(doc);
      if (!existing) {
        return doc;
      }
      if (existing.customGrid) {
        return applyInsertHeight(doc);
      }
      const insetMm = layoutInsetMm(existing);
      const worldTools = doc.tools.map((tool) => {
        const world = toolInWorldSpace(tool, doc.calibrations);
        return { ...world, clearanceMm: tool.clearanceMm ?? 0 };
      });
      const sized = binUnitsForLayout({
        tools: worldTools,
        maxUnits: 12,
        boundsFor: binInnerBounds(doc, insetMm),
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
          lipDesign: existing.lipDesign,
          pocketOffsetMm,
        }).apply(shifted),
      );
    },
    invert: (doc) => doc,
  };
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
      const existing = binShellFeature(doc);
      const wallThicknessMm =
        options.wallThicknessMm ?? existing?.wallThicknessMm ?? 1;
      const insetMm = layoutInsetMm(existing ?? undefined, wallThicknessMm);
      const origin = layoutOriginOffsetMm(existing ?? undefined);
      const pocketOffsetMm =
        options.pocketOffsetMm ??
        existing?.pocketOffsetMm ??
        INSERT_POCKET_OFFSET_DEFAULT_MM;
      const offsetMm = options.clearanceMm;
      const worldTools = doc.tools
        .filter((tool) => !isLayoutAccessory(tool))
        .map((tool) => ({
          ...toolInWorldSpace(tool, doc.calibrations),
          clearanceMm: offsetMm,
        }));
      const lockedGrid =
        existing?.customGrid === true
          ? { unitsX: existing.unitsX, unitsY: existing.unitsY }
          : null;
      const packed =
        worldTools.length === 0
          ? {
              unitsX: existing?.unitsX ?? 1,
              unitsY: existing?.unitsY ?? 1,
              placements: [] as ArrangementPlacement[],
              fitted: true,
            }
          : lockedGrid
            ? (() => {
                const inner = binInnerBounds(
                  doc,
                  insetMm,
                )(lockedGrid.unitsX, lockedGrid.unitsY);
                const result = optimizeLayout({
                  tools: worldTools,
                  bounds: inner,
                  clearanceMm: PACK_GAP_MM,
                });
                return {
                  unitsX: lockedGrid.unitsX,
                  unitsY: lockedGrid.unitsY,
                  placements: result.placements,
                  fitted: result.fitted,
                };
              })()
            : smallestPackedBin({
                tools: worldTools,
                clearanceMm: PACK_GAP_MM,
                maxUnits: 12,
                boundsFor: binInnerBounds(doc, insetMm),
              });
      const inner = binInnerBounds(doc, insetMm)(
        packed.unitsX,
        packed.unitsY,
      );
      const placed = worldTools.map((tool) => {
        const p = packed.placements.find((pl) => pl.toolId === tool.id);
        return p ? { ...tool, transform: p.transform } : tool;
      });
      const center = centerShiftForLayout(placed, inner);
      const packedPlacements = packed.placements.map((p) => ({
        ...p,
        transform: {
          ...p.transform,
          translation: {
            x: p.transform.translation.x + center.x + origin,
            y: p.transform.translation.y + center.y + origin,
          },
        },
      }));
      const shapePlacements: ArrangementPlacement[] = doc.tools
        .filter((tool) => isLayoutAccessory(tool))
        .map((tool) => ({
          toolId: tool.id,
          transform: tool.transform,
        }));
      const placements = [...packedPlacements, ...shapePlacements];
      const { heightUnits } = insertHeightFromPocketing(
        {
          pocketDepthMm: maxPocketDepthMm(
            doc.tools.filter((tool) => !isLayoutAccessory(tool)),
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
        lipDesign: existing?.lipDesign,
        pocketOffsetMm,
        customGrid: lockedGrid !== null,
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
            clearanceMm: isLayoutAccessory(tool) ? 0 : offsetMm,
            transform: p ? p.transform : tool.transform,
          };
        }),
      };
      return syncCavitiesCommand().apply(next);
    },
    invert: (doc) => doc,
  };
}

export function setInsertGridUnitsCommand(
  unitsX: number,
  unitsY: number,
): Command {
  return {
    id: "insert-grid-units",
    type: "SetInsertGridUnits",
    label: `Grid ${clampUnitCount(unitsX)}×${clampUnitCount(unitsY)}`,
    apply: (doc) =>
      applyInsertHeight(
        configureBinShellCommand({
          id: binShellFeature(doc)?.id ?? "insert-bin",
          unitsX,
          unitsY,
          customGrid: true,
        }).apply(doc),
      ),
    invert: (doc) => doc,
  };
}

export function setInsertCustomGridCommand(enabled: boolean): Command {
  return {
    id: `insert-custom-grid-${enabled ? "on" : "off"}`,
    type: "SetInsertCustomGrid",
    label: enabled ? "Custom grid on" : "Custom grid off",
    apply: (doc) => {
      const next = configureBinShellCommand({
        id: binShellFeature(doc)?.id ?? "insert-bin",
        customGrid: enabled,
      }).apply(doc);
      return enabled ? next : autosizeInsertBinCommand().apply(next);
    },
    invert: (doc) => doc,
  };
}

export function setInsertSplitToBuildPlateCommand(enabled: boolean): Command {
  return {
    id: `insert-split-${Date.now()}`,
    type: "SetInsertSplitToBuildPlate",
    label: enabled ? "Split to build plate" : "Single piece",
    apply: (doc) => patchBinShell(doc, { splitToBuildPlate: enabled }),
    invert: (doc) => doc,
  };
}

export function setInsertBuildPlateSizeCommand(
  widthMm: number,
  depthMm: number,
): Command {
  return {
    id: `insert-bed-${Date.now()}`,
    type: "SetInsertBuildPlateSize",
    label: "Set build plate size",
    apply: (doc) =>
      patchBinShell(doc, {
        buildPlateWidthMm: clampBuildPlateMm(widthMm),
        buildPlateDepthMm: clampBuildPlateMm(depthMm),
        splitToBuildPlate: true,
      }),
    invert: (doc) => doc,
  };
}

export function setInsertGridSizeMmCommand(gridSizeMm: number): Command {
  const nextSize = clampGridSizeMm(gridSizeMm);
  return {
    id: "insert-grid-size-mm",
    type: "SetInsertGridSizeMm",
    label: `Grid size ${nextSize} mm`,
    apply: (doc) => {
      const withSize = {
        ...doc,
        gridfinity: {
          ...doc.gridfinity,
          gridSizeMm: nextSize,
        },
      };
      const flagged = patchBinShell(withSize, { customGridSize: true });
      const bin = binShellFeature(flagged);
      if (bin?.customGrid) {
        return applyInsertHeight(flagged);
      }
      return autosizeInsertBinCommand().apply(flagged);
    },
    invert: (doc) => doc,
  };
}

export function setInsertCustomGridSizeCommand(enabled: boolean): Command {
  return {
    id: `insert-custom-grid-size-${enabled ? "on" : "off"}`,
    type: "SetInsertCustomGridSize",
    label: enabled ? "Custom grid size on" : "Custom grid size off",
    apply: (doc) => {
      const withFlag = patchBinShell(doc, { customGridSize: enabled });
      if (enabled) {
        return withFlag;
      }
      const reset = {
        ...withFlag,
        gridfinity: {
          ...withFlag.gridfinity,
          gridSizeMm: DEFAULT_GRIDFINITY_PROFILE.gridSizeMm,
        },
      };
      const bin = binShellFeature(reset);
      if (bin?.customGrid) {
        return applyInsertHeight(reset);
      }
      return autosizeInsertBinCommand().apply(reset);
    },
    invert: (doc) => doc,
  };
}

export { syncCavitiesCommand } from "./helpers.js";
