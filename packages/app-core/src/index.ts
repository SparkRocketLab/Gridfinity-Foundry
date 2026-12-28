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

  /** Sets the design name without recording an undo step. */
  rename(title: string): StudioDocument {
    this.document = {
      ...this.document,
      meta: { ...this.document.meta, title },
    };
    return this.document;
  }

  dispatch(command: Command, options?: { coalesce?: boolean }): StudioDocument {
    if (options?.coalesce && this.undoStack.length > 0) {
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
    const restored = command.invert?.(current) ?? current;
    this.document =
      command.type === "SetTitle"
        ? restored
        : {
            ...restored,
            meta: { ...restored.meta, title: current.meta.title },
          };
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
    id: "set-title",
    type: "SetTitle",
    label: `Rename to "${title}"`,
    apply: (doc) => ({
      ...doc,
      meta: { ...doc.meta, title },
    }),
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
  peanutExtraCount?: number;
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
  options: ConfigureBaseplateOptions,
  existing: Feature | undefined,
): Parameters<typeof buildBaseplateFeature>[0] {
  const existingPlate =
    existing?.kind === "baseplate" ? existing : undefined;
  return {
    unitsX: clampUnitCount(options.unitsX ?? existingPlate?.unitsX ?? 3),
    unitsY: clampUnitCount(options.unitsY ?? existingPlate?.unitsY ?? 2),
    magnets: options.magnets ?? existingPlate?.magnets ?? false,
    screws: options.screws ?? existingPlate?.screws ?? false,
    ultralight: options.ultralight ?? existingPlate?.ultralight ?? false,
    interconnects:
      options.interconnects ?? existingPlate?.interconnects ?? false,
    peanutExtraCount:
      options.peanutExtraCount ?? existingPlate?.peanutExtraCount ?? 0,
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
      const gridSizeMm = clampGridSizeMm(
        options.gridSizeMm ?? doc.gridfinity.gridSizeMm,
      );
      const feature = buildBaseplateFeature(
        resolveBaseplateOptions(options, existing),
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
  };
}

export {
  binShellFeature,
  configureBinShellCommand,
  configureStandaloneBinCommand,
  removeBinCellCommand,
  restoreBinCellCommand,
} from "./binCommands.js";
export type {
  ConfigureBinShellOptions,
  ConfigureStandaloneBinOptions,
} from "./binCommands.js";

export {
  autosizeInsertBinCommand,
  deleteToolCommand,
  duplicateToolCommand,
  prepareInsertLayoutCommand,
  setAllToolsPocketDepthCommand,
  setInsertPocketOffsetCommand,
  setInsertLipDesignCommand,
  setInsertSplitToBuildPlateCommand,
  setInsertBuildPlateSizeCommand,
  setInsertCustomGridCommand,
  setInsertCustomGridSizeCommand,
  setInsertGridSizeMmCommand,
  setInsertGridUnitsCommand,
  addInsertShapeCommand,
  setFingerNotchSlotCommand,
  setFingerNotchDiameterCommand,
  setFingerNotchDepthCommand,
  setPocketShapeSizeCommand,
  setPocketShapeDepthCommand,
  addInsertTopTextCommand,
  setTopTextContentCommand,
  setTopTextSizeCommand,
  setToolNameCommand,
  setToolOutlinesCommand,
  setToolTransformCommand,
  setTraceOffsetCommand,
  syncCavitiesCommand,
  upsertAssetCommand,
  upsertCalibrationCommand,
  upsertToolCommand,
  addMeshToolCommand,
  defaultMeshToolName,
  prepareMeshCutoutLayoutCommand,
  setMeshClearanceCommand,
  setMeshCutoutModeCommand,
  setMeshLayoutFaceCommand,
} from "./insertCommands.js";
export type {
  AddMeshToolOptions,
  SetMeshLayoutFaceOptions,
} from "./insertCommands.js";
