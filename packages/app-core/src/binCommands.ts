import type {
  BinFrontSide,
  BinLabelStyle,
  BinStyle,
  Feature,
  LipDesign,
} from "@gridfinity-studio/document";
import {
  DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
  clampInsertHeightUnits,
  clampInteriorWallThicknessMm,
  clampUnitCount,
  clampWallThicknessMm,
  floorThicknessForBinStyle,
} from "@gridfinity-studio/gridfinity";
import { commandPatchSlot, type Command } from "./command.js";
import { configureBinShellCommand } from "./insertCommands.js";

export type ConfigureStandaloneBinOptions = {
  unitsX?: number;
  unitsY?: number;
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
};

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
      const pocketOffsetMm = floorThicknessForBinStyle(
        binStyle,
        wallThicknessMm,
        {
          magnets,
          lipDesign,
          heightUnits,
        },
      );
      return configureBinShellCommand({
        id: existing.id,
        unitsX,
        unitsY,
        heightUnits,
        wallThicknessMm,
        interiorWallThicknessMm,
        compartmentsX: options.compartmentsX ?? existing.compartmentsX ?? 1,
        compartmentsY: options.compartmentsY ?? existing.compartmentsY ?? 1,
        binStyle,
        pocketOffsetMm,
        lipDesign,
        magnets,
        screws: false,
        labelSlot: options.labelSlot ?? existing.labelSlot,
        labelStyle: options.labelStyle ?? existing.labelStyle ?? "tape12",
        labelLengthMm: options.labelLengthMm ?? existing.labelLengthMm ?? 0,
        frontSide: options.frontSide ?? existing.frontSide,
      }).apply(doc);
    },
    invert: (doc) => doc,
  };
}

export function binShellFeature(doc: {
  features: Feature[];
}): Extract<Feature, { kind: "binShell" }> | null {
  const bin = doc.features.find((feature) => feature.kind === "binShell");
  return bin?.kind === "binShell" ? bin : null;
}
