import type {
  BinFrontSide,
  BinLabelStyle,
  BinStyle,
  Feature,
  LipDesign,
  StudioDocument,
} from "@gridfinity-studio/document";
import { LIP_DESIGNS } from "@gridfinity-studio/document";
import {
  DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
  DEFAULT_INSERT_BUILD_PLATE_MM,
  INSERT_POCKET_OFFSET_DEFAULT_MM,
  buildBinShellFeature,
  clampInsertHeightUnits,
  clampInteriorWallThicknessMm,
  clampUnitCount,
  clampWallThicknessMm,
  floorThicknessForBinStyle,
  occupancyAfterResize,
  removeOccupancyCell,
  restoreOccupancyCell,
} from "@gridfinity-studio/gridfinity";
import { commandPatchSlot, type Command } from "./command.js";

export type ConfigureBinShellOptions = {
  id?: string;
  unitsX?: number;
  unitsY?: number;
  occupiedCells?: Array<{ col: number; row: number }> | null;
  heightUnits?: number;
  wallThicknessMm?: number;
  interiorWallThicknessMm?: number;
  compartmentsX?: number;
  compartmentsY?: number;
  binStyle?: BinStyle;
  lipDesign?: LipDesign;
  magnets?: boolean;
  screws?: boolean;
  labelSlot?: boolean;
  labelStyle?: BinLabelStyle;
  labelLengthMm?: number;
  frontSide?: BinFrontSide;
  fingerScoop?: boolean;
  fingerScoopSide?: BinFrontSide;
  fingerScoopLengthMm?: number;
  fingerScoopOffsetMm?: number;
  fingerScoopRadiusMm?: number;
  pocketOffsetMm?: number;
  customGrid?: boolean;
  customGridSize?: boolean;
  splitToBuildPlate?: boolean;
  buildPlateWidthMm?: number;
  buildPlateDepthMm?: number;
  /**
   * When true, replace every binShell with this one (legacy Cutout behavior).
   * Default updates / creates a single bin by id and leaves other bins alone.
   */
  replaceAllBins?: boolean;
};

export type ConfigureStandaloneBinOptions = {
  unitsX?: number;
  unitsY?: number;
  occupiedCells?: Array<{ col: number; row: number }> | null;
  heightUnits?: number;
  wallThicknessMm?: number;
  interiorWallThicknessMm?: number;
  compartmentsX?: number;
  compartmentsY?: number;
  binStyle?: BinStyle;
  lipDesign?: LipDesign;
  magnets?: boolean;
  labelSlot?: boolean;
  labelStyle?: BinLabelStyle;
  labelLengthMm?: number;
  frontSide?: BinFrontSide;
  fingerScoop?: boolean;
  fingerScoopSide?: BinFrontSide;
  fingerScoopLengthMm?: number;
  fingerScoopOffsetMm?: number;
  fingerScoopRadiusMm?: number;
};

export function binShellFeature(doc: {
  features: Feature[];
}): Extract<Feature, { kind: "binShell" }> | null {
  const bin = doc.features.find((feature) => feature.kind === "binShell");
  return bin?.kind === "binShell" ? bin : null;
}

export function normalizeLipDesign(value: unknown): LipDesign {
  return LIP_DESIGNS.includes(value as LipDesign)
    ? (value as LipDesign)
    : "default";
}

/** Partial update for a binShell feature; unspecified fields keep existing values. */
export function configureBinShellCommand(
  options: ConfigureBinShellOptions,
): Command {
  const binId = options.id ?? "insert-bin";
  return {
    id: `cfg-bin-${binId}-${commandPatchSlot(options, ["id", "replaceAllBins"])}`,
    type: "ConfigureBinShell",
    label: "Configure bin",
    apply: (doc) => {
      const existing =
        (options.id
          ? doc.features.find(
              (f) => f.kind === "binShell" && f.id === options.id,
            )
          : undefined) ?? binShellFeature(doc) ?? undefined;
      const existingBin = existing?.kind === "binShell" ? existing : undefined;
      const unitsX = clampUnitCount(
        options.unitsX ?? existingBin?.unitsX ?? 2,
      );
      const unitsY = clampUnitCount(
        options.unitsY ?? existingBin?.unitsY ?? 1,
      );
      const occupiedCells =
        options.occupiedCells === null
          ? undefined
          : options.occupiedCells !== undefined
            ? options.occupiedCells
            : existingBin
              ? occupancyAfterResize(
                  existingBin.unitsX,
                  existingBin.unitsY,
                  unitsX,
                  unitsY,
                  existingBin.occupiedCells,
                )
              : undefined;
      const feature = buildBinShellFeature({
        id: options.id ?? existingBin?.id ?? "insert-bin",
        unitsX,
        unitsY,
        occupiedCells,
        heightUnits: clampInsertHeightUnits(
          options.heightUnits ?? existingBin?.heightUnits ?? 6,
          20,
        ),
        magnets: options.magnets ?? existingBin?.magnets,
        screws: options.screws ?? existingBin?.screws,
        labelSlot: options.labelSlot ?? existingBin?.labelSlot,
        labelStyle: options.labelStyle ?? existingBin?.labelStyle,
        labelLengthMm: options.labelLengthMm ?? existingBin?.labelLengthMm,
        frontSide: options.frontSide ?? existingBin?.frontSide,
        fingerScoop: options.fingerScoop ?? existingBin?.fingerScoop,
        fingerScoopSide:
          options.fingerScoopSide ?? existingBin?.fingerScoopSide,
        fingerScoopLengthMm:
          options.fingerScoopLengthMm ?? existingBin?.fingerScoopLengthMm,
        fingerScoopOffsetMm:
          options.fingerScoopOffsetMm ?? existingBin?.fingerScoopOffsetMm,
        fingerScoopRadiusMm:
          options.fingerScoopRadiusMm ?? existingBin?.fingerScoopRadiusMm,
        lipDesign: normalizeLipDesign(
          options.lipDesign ?? existingBin?.lipDesign,
        ),
        wallThicknessMm:
          options.wallThicknessMm ?? existingBin?.wallThicknessMm,
        interiorWallThicknessMm:
          options.interiorWallThicknessMm ??
          existingBin?.interiorWallThicknessMm,
        compartmentsX: options.compartmentsX ?? existingBin?.compartmentsX,
        compartmentsY: options.compartmentsY ?? existingBin?.compartmentsY,
        binStyle: options.binStyle ?? existingBin?.binStyle,
        pocketOffsetMm:
          options.pocketOffsetMm ??
          existingBin?.pocketOffsetMm ??
          INSERT_POCKET_OFFSET_DEFAULT_MM,
        customGrid: options.customGrid ?? existingBin?.customGrid,
        customGridSize: options.customGridSize ?? existingBin?.customGridSize,
        splitToBuildPlate:
          options.splitToBuildPlate ?? existingBin?.splitToBuildPlate,
        buildPlateWidthMm:
          options.buildPlateWidthMm ??
          existingBin?.buildPlateWidthMm ??
          DEFAULT_INSERT_BUILD_PLATE_MM,
        buildPlateDepthMm:
          options.buildPlateDepthMm ??
          existingBin?.buildPlateDepthMm ??
          DEFAULT_INSERT_BUILD_PLATE_MM,
      });
      if (options.replaceAllBins === true) {
        return {
          ...doc,
          features: [
            feature,
            ...doc.features.filter((f) => f.kind !== "binShell"),
          ],
        };
      }
      if (existingBin) {
        return {
          ...doc,
          features: doc.features.map((f) =>
            f.id === existingBin.id ? feature : f,
          ),
        };
      }
      return { ...doc, features: [...doc.features, feature] };
    },
  };
}

/** Parametric update for the dedicated Bin product (clamps invalid dimensions). */
export function configureStandaloneBinCommand(
  options: ConfigureStandaloneBinOptions,
): Command {
  return {
    id: `cfg-standalone-bin-${commandPatchSlot(options)}`,
    type: "ConfigureBinShell",
    label: "Configure bin",
    apply: (doc) => {
      const existing = binShellFeature(doc);
      if (!existing) {
        return doc;
      }
      const unitsX = clampUnitCount(options.unitsX ?? existing.unitsX);
      const unitsY = clampUnitCount(options.unitsY ?? existing.unitsY);
      const heightUnits = clampInsertHeightUnits(
        options.heightUnits ?? existing.heightUnits,
        20,
      );
      const binStyle = options.binStyle ?? existing.binStyle ?? "normal";
      const magnets = options.magnets ?? existing.magnets;
      const lipDesign = options.lipDesign ?? existing.lipDesign;
      const wallThicknessMm = clampWallThicknessMm(
        options.wallThicknessMm ?? existing.wallThicknessMm,
        unitsX,
        unitsY,
      );
      const interiorWallThicknessMm = clampInteriorWallThicknessMm(
        options.interiorWallThicknessMm ??
          existing.interiorWallThicknessMm ??
          DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
        unitsX,
        unitsY,
        wallThicknessMm,
      );
      return configureBinShellCommand({
        id: existing.id,
        unitsX,
        unitsY,
        occupiedCells: options.occupiedCells,
        heightUnits,
        wallThicknessMm,
        interiorWallThicknessMm,
        compartmentsX: options.compartmentsX ?? existing.compartmentsX ?? 1,
        compartmentsY: options.compartmentsY ?? existing.compartmentsY ?? 1,
        binStyle,
        pocketOffsetMm: floorThicknessForBinStyle(
          binStyle,
          wallThicknessMm,
          { magnets, lipDesign, heightUnits },
        ),
        lipDesign,
        magnets,
        screws: false,
        labelSlot: options.labelSlot ?? existing.labelSlot,
        labelStyle: options.labelStyle ?? existing.labelStyle ?? "tape12",
        labelLengthMm: options.labelLengthMm ?? existing.labelLengthMm ?? 0,
        frontSide: options.frontSide ?? existing.frontSide,
        fingerScoop: options.fingerScoop ?? existing.fingerScoop ?? false,
        fingerScoopSide:
          options.fingerScoopSide ?? existing.fingerScoopSide,
        fingerScoopLengthMm:
          options.fingerScoopLengthMm ?? existing.fingerScoopLengthMm ?? 0,
        fingerScoopOffsetMm:
          options.fingerScoopOffsetMm ?? existing.fingerScoopOffsetMm ?? 0,
        fingerScoopRadiusMm:
          options.fingerScoopRadiusMm ?? existing.fingerScoopRadiusMm,
      }).apply(doc);
    },
  };
}

export function removeBinCellCommand(col: number, row: number): Command {
  return {
    id: `remove-bin-cell-${col}-${row}`,
    type: "RemoveBinCell",
    label: "Remove bin cell",
    apply: (doc) => {
      const bin = binShellFeature(doc);
      if (!bin) {
        return doc;
      }
      const next = removeOccupancyCell(
        bin.unitsX,
        bin.unitsY,
        bin.occupiedCells,
        col,
        row,
      );
      if (!next) {
        return doc;
      }
      return configureBinShellCommand({
        id: bin.id,
        occupiedCells: next,
      }).apply(doc);
    },
  };
}

export function restoreBinCellCommand(col: number, row: number): Command {
  return {
    id: `restore-bin-cell-${col}-${row}`,
    type: "RestoreBinCell",
    label: "Restore bin cell",
    apply: (doc) => {
      const bin = binShellFeature(doc);
      if (!bin) {
        return doc;
      }
      const next = restoreOccupancyCell(
        bin.unitsX,
        bin.unitsY,
        bin.occupiedCells,
        col,
        row,
      );
      if (next === null) {
        return doc;
      }
      return configureBinShellCommand({
        id: bin.id,
        occupiedCells: next ?? null,
      }).apply(doc);
    },
  };
}

/** Patch the primary binShell; only `patch` fields need to be supplied. */
export function patchBinShell(
  doc: StudioDocument,
  patch: Partial<ConfigureBinShellOptions>,
): StudioDocument {
  const bin = binShellFeature(doc);
  return configureBinShellCommand({
    id: bin?.id ?? "insert-bin",
    ...patch,
  }).apply(doc);
}
