import type { Feature, StudioDocument } from "@gridfinity-studio/document";
import { createEmptyDocument } from "@gridfinity-studio/document";
import {
  DEFAULT_BUILD_PLATE_MM,
  buildBaseplateFeature,
  clampBuildPlateMm,
  clampGridSizeMm,
  clampUnitCount,
} from "@gridfinity-studio/gridfinity";
import { commandPatchSlot, type Command } from "./command.js";

export type { Command } from "./command.js";

export class DocumentSession {
  private document: StudioDocument;
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];

  constructor(document: StudioDocument = createEmptyDocument()) {
    this.document = document;
  }

  get Document(): StudioDocument {
    return this.document;
  }

  get CanUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get CanRedo(): boolean {
    return this.redoStack.length > 0;
  }

  replace(document: StudioDocument): StudioDocument {
    this.document = document;
    this.undoStack = [];
    this.redoStack = [];
    return this.document;
  }

  dispatch(command: Command, options?: { coalesce?: boolean }): StudioDocument {
    if (
      options?.coalesce &&
      this.undoStack.length > 0
    ) {
      const last = this.undoStack[this.undoStack.length - 1]!;
      if (last.id === command.id && last.type === command.type) {
        this.document = command.apply(this.document);
        this.undoStack[this.undoStack.length - 1] = {
          ...command,
          invert: last.invert,
          apply: command.apply,
        };
        this.redoStack = [];
        this.document = {
          ...this.document,
          meta: {
            ...this.document.meta,
            updatedAt: new Date().toISOString(),
          },
        };
        return this.document;
      }
    }
    const before = this.document;
    this.document = command.apply(before);
    this.undoStack.push({
      ...command,
      invert: () => before,
      apply: command.apply,
    });
    this.redoStack = [];
    this.document = {
      ...this.document,
      meta: {
        ...this.document.meta,
        updatedAt: new Date().toISOString(),
      },
    };
    return this.document;
  }

  undo(): StudioDocument {
    const command = this.undoStack.pop();
    if (!command) {
      return this.document;
    }
    const current = this.document;
    this.document = command.invert(current);
    this.redoStack.push(command);
    return this.document;
  }

  redo(): StudioDocument {
    const command = this.redoStack.pop();
    if (!command) {
      return this.document;
    }
    this.document = command.apply(this.document);
    this.undoStack.push(command);
    return this.document;
  }
}

export function setTitleCommand(title: string): Command {
  return {
    id: `set-title-${Date.now()}`,
    type: "SetTitle",
    label: `Rename to "${title}"`,
    apply: (doc) => ({
      ...doc,
      meta: { ...doc.meta, title },
    }),
    invert: (doc) => doc,
  };
}

export function setGridSizeCommand(gridSizeMm: number): Command {
  const next = clampGridSizeMm(gridSizeMm);
  return {
    id: `set-grid-size-${Date.now()}`,
    type: "SetGridSize",
    label: `Set grid size to ${next} mm`,
    apply: (doc) => ({
      ...doc,
      gridfinity: {
        ...doc.gridfinity,
        gridSizeMm: next,
      },
    }),
    invert: (doc) => doc,
  };
}

export type UpsertBaseplateOptions = {
  unitsX: number;
  unitsY: number;
  magnets?: boolean;
  screws?: boolean;
  ultralight?: boolean;
  interconnects?: boolean;
  splitToBuildPlate?: boolean;
  buildPlateWidthMm?: number;
  buildPlateDepthMm?: number;
  spacerWestMm?: number;
  spacerEastMm?: number;
  spacerSouthMm?: number;
  spacerNorthMm?: number;
  id?: string;
};

function resolveBaseplateOptions(
  options: UpsertBaseplateOptions,
  existing: Feature | undefined,
): Parameters<typeof buildBaseplateFeature>[0] {
  const existingPlate =
    existing?.kind === "baseplate" ? existing : undefined;
  return {
    unitsX: clampUnitCount(options.unitsX),
    unitsY: clampUnitCount(options.unitsY),
    magnets: options.magnets ?? existingPlate?.magnets ?? false,
    screws: options.screws ?? existingPlate?.screws ?? false,
    ultralight: options.ultralight ?? existingPlate?.ultralight ?? false,
    interconnects:
      options.interconnects ?? existingPlate?.interconnects ?? false,
    splitToBuildPlate:
      options.splitToBuildPlate ?? existingPlate?.splitToBuildPlate ?? false,
    buildPlateWidthMm: clampBuildPlateMm(
      options.buildPlateWidthMm ??
        existingPlate?.buildPlateWidthMm ??
        DEFAULT_BUILD_PLATE_MM,
    ),
    buildPlateDepthMm: clampBuildPlateMm(
      options.buildPlateDepthMm ??
        existingPlate?.buildPlateDepthMm ??
        DEFAULT_BUILD_PLATE_MM,
    ),
    spacerWestMm: options.spacerWestMm ?? existingPlate?.spacerWestMm ?? 0,
    spacerEastMm: options.spacerEastMm ?? existingPlate?.spacerEastMm ?? 0,
    spacerSouthMm: options.spacerSouthMm ?? existingPlate?.spacerSouthMm ?? 0,
    spacerNorthMm: options.spacerNorthMm ?? existingPlate?.spacerNorthMm ?? 0,
    id: options.id ?? existingPlate?.id ?? "baseplate",
  };
}

export function upsertBaseplateCommand(
  options: UpsertBaseplateOptions,
): Command {
  return {
    id: `upsert-baseplate-${Date.now()}`,
    type: "UpsertBaseplate",
    label: `Baseplate ${clampUnitCount(options.unitsX)}×${clampUnitCount(options.unitsY)}`,
    apply: (doc) => {
      const existing = doc.features.find((f) => f.kind === "baseplate");
      const feature = buildBaseplateFeature(
        resolveBaseplateOptions(options, existing),
      );
      const features: Feature[] = [
        ...doc.features.filter((f) => f.kind !== "baseplate"),
        feature,
      ];
      return { ...doc, features };
    },
    invert: (doc) => doc,
  };
}

export type ConfigureBaseplateOptions = {
  gridSizeMm?: number;
  unitsX?: number;
  unitsY?: number;
  magnets?: boolean;
  screws?: boolean;
  ultralight?: boolean;
  interconnects?: boolean;
  splitToBuildPlate?: boolean;
  buildPlateWidthMm?: number;
  buildPlateDepthMm?: number;
  spacerWestMm?: number;
  spacerEastMm?: number;
  spacerSouthMm?: number;
  spacerNorthMm?: number;
  id?: string;
};

/** Single undoable update for grid pitch + baseplate size / split. */
export function configureBaseplateCommand(
  options: ConfigureBaseplateOptions,
): Command {
  return {
    id: `configure-baseplate-${commandPatchSlot(options)}`,
    type: "ConfigureBaseplate",
    label: "Configure baseplate",
    apply: (doc) => {
      const existing = doc.features.find((f) => f.kind === "baseplate");
      const existingPlate =
        existing?.kind === "baseplate" ? existing : undefined;
      const gridSizeMm = clampGridSizeMm(
        options.gridSizeMm ?? doc.gridfinity.gridSizeMm,
      );
      const unitsX = clampUnitCount(
        options.unitsX ?? existingPlate?.unitsX ?? 3,
      );
      const unitsY = clampUnitCount(
        options.unitsY ?? existingPlate?.unitsY ?? 2,
      );
      const feature = buildBaseplateFeature(
        resolveBaseplateOptions(
          {
            unitsX,
            unitsY,
            magnets: options.magnets,
            screws: options.screws,
            ultralight: options.ultralight,
            interconnects: options.interconnects,
            splitToBuildPlate: options.splitToBuildPlate,
            buildPlateWidthMm: options.buildPlateWidthMm,
            buildPlateDepthMm: options.buildPlateDepthMm,
            spacerWestMm: options.spacerWestMm,
            spacerEastMm: options.spacerEastMm,
            spacerSouthMm: options.spacerSouthMm,
            spacerNorthMm: options.spacerNorthMm,
            id: options.id,
          },
          existing,
        ),
      );
      return {
        ...doc,
        gridfinity: {
          ...doc.gridfinity,
          gridSizeMm,
        },
        features: [
          ...doc.features.filter((f) => f.kind !== "baseplate"),
          feature,
        ],
      };
    },
    invert: (doc) => doc,
  };
}

export {
  binShellFeature,
  configureStandaloneBinCommand,
} from "./binCommands.js";
export type { ConfigureStandaloneBinOptions } from "./binCommands.js";

export {
  autosizeInsertBinCommand,
  configureBinShellCommand,
  deleteMeasurementCommand,
  deleteToolCommand,
  duplicateToolCommand,
  fitBinToToolsCommand,
  mirrorToolCommand,
  optimizeLayoutCommand,
  prepareInsertLayoutCommand,
  replaceDocumentCommand,
  rotateToolCommand,
  scaleToolCommand,
  setAllToolsPocketDepthCommand,
  setArrangementPlacementsCommand,
  setInsertPocketOffsetCommand,
  setInsertLipDesignCommand,
  setInsertSplitToBuildPlateCommand,
  setInsertBuildPlateSizeCommand,
  setInsertCustomGridCommand,
  setInsertCustomGridSizeCommand,
  setInsertGridSizeMmCommand,
  setInsertGridUnitsCommand,
  addInsertShapeCommand,
  setFingerNotchLengthCommand,
  setFingerNotchSlotCommand,
  setFingerNotchDiameterCommand,
  setFingerNotchDepthCommand,
  setPocketShapeSizeCommand,
  setPocketShapeDepthCommand,
  addInsertTopTextCommand,
  setTopTextContentCommand,
  setTopTextSizeCommand,
  setToolClearanceCommand,
  setToolDepthCommand,
  setToolNameCommand,
  setToolOutlinesCommand,
  setToolTransformCommand,
  setTraceOffsetCommand,
  syncCavitiesCommand,
  upsertAssetCommand,
  upsertCalibrationCommand,
  upsertMeasurementCommand,
  upsertToolCommand,
} from "./insertCommands.js";
export type { ConfigureBinShellOptions } from "./insertCommands.js";

