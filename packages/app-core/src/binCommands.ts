import type {
  BinFrontSide,
  BinLabelStyle,
  BinStyle,
  Feature,
  LipDesign,
} from "@gridfinity-studio/document";
import { createEntityId } from "@gridfinity-studio/document";
import {
  DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
  DEFAULT_BIN_WALL_THICKNESS_MM,
  DEFAULT_INSERT_BUILD_PLATE_MM,
  buildBinShellFeature,
  clampCompartmentCount,
  clampInsertHeightUnits,
  clampInteriorWallThicknessMm,
  clampUnitCount,
  clampWallThicknessMm,
  floorThicknessForBinStyle,
} from "@gridfinity-studio/gridfinity";
import type { Command } from "./command.js";
import { configureBinShellCommand } from "./insertCommands.js";

export type AddBinShellOptions = {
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
  id?: string;
};

/** Append an independently configured Gridfinity bin to the document. */
export function addBinShellCommand(options: AddBinShellOptions = {}): Command {
  const id = options.id ?? createEntityId("bin");
  const unitsX = clampUnitCount(options.unitsX ?? 2);
  const unitsY = clampUnitCount(options.unitsY ?? 1);
  const heightUnits = clampInsertHeightUnits(options.heightUnits ?? 6, 20);
  const binStyle = options.binStyle ?? "normal";
  const wallThicknessMm = clampWallThicknessMm(
    options.wallThicknessMm ?? DEFAULT_BIN_WALL_THICKNESS_MM,
    unitsX,
    unitsY,
  );
  const interiorWallThicknessMm = clampInteriorWallThicknessMm(
    options.interiorWallThicknessMm ?? DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
    unitsX,
    unitsY,
    wallThicknessMm,
  );
  const magnets = options.magnets ?? false;
  const lipDesign = options.lipDesign ?? "default";
  const pocketOffsetMm = floorThicknessForBinStyle(binStyle, wallThicknessMm, {
    magnets,
    lipDesign,
    heightUnits,
  });
  return {
    id: `add-bin-${id}`,
    type: "AddBinShell",
    label: `Add bin ${unitsX}×${unitsY}×${heightUnits}`,
    apply: (doc) => {
      const feature = buildBinShellFeature({
        id,
        unitsX,
        unitsY,
        heightUnits,
        wallThicknessMm,
        interiorWallThicknessMm,
        compartmentsX: clampCompartmentCount(options.compartmentsX ?? 1),
        compartmentsY: clampCompartmentCount(options.compartmentsY ?? 1),
        binStyle,
        pocketOffsetMm,
        lipDesign,
        magnets,
        screws: false,
        labelSlot: options.labelSlot ?? false,
        labelStyle: options.labelStyle ?? "tape12",
        labelLengthMm: options.labelLengthMm ?? 0,
        frontSide: options.frontSide ?? "south",
        splitToBuildPlate: false,
        buildPlateWidthMm: DEFAULT_INSERT_BUILD_PLATE_MM,
        buildPlateDepthMm: DEFAULT_INSERT_BUILD_PLATE_MM,
      });
      return { ...doc, features: [...doc.features, feature] };
    },
    invert: (doc) => doc,
  };
}

export function removeBinShellCommand(binId: string): Command {
  return {
    id: `remove-bin-${binId}`,
    type: "RemoveBinShell",
    label: "Remove bin",
    apply: (doc) => {
      const bins = doc.features.filter((f) => f.kind === "binShell");
      if (bins.length <= 1) {
        return doc;
      }
      return {
        ...doc,
        features: doc.features.filter((f) => f.id !== binId),
      };
    },
    invert: (doc) => doc,
  };
}

export type ConfigureStandaloneBinOptions = {
  id: string;
  unitsX: number;
  unitsY: number;
  heightUnits: number;
  wallThicknessMm: number;
  interiorWallThicknessMm: number;
  compartmentsX: number;
  compartmentsY: number;
  binStyle: BinStyle;
  lipDesign: LipDesign;
  magnets: boolean;
  labelSlot: boolean;
  labelStyle: BinLabelStyle;
  labelLengthMm: number;
  frontSide: BinFrontSide;
};

/** Parametric update for the dedicated Bin product (clamps invalid dimensions). */
export function configureStandaloneBinCommand(
  options: ConfigureStandaloneBinOptions,
): Command {
  const unitsX = clampUnitCount(options.unitsX);
  const unitsY = clampUnitCount(options.unitsY);
  const heightUnits = clampInsertHeightUnits(options.heightUnits, 20);
  const wallThicknessMm = clampWallThicknessMm(
    options.wallThicknessMm,
    unitsX,
    unitsY,
  );
  const interiorWallThicknessMm = clampInteriorWallThicknessMm(
    options.interiorWallThicknessMm,
    unitsX,
    unitsY,
    wallThicknessMm,
  );
  const compartmentsX = clampCompartmentCount(options.compartmentsX);
  const compartmentsY = clampCompartmentCount(options.compartmentsY);
  const pocketOffsetMm = floorThicknessForBinStyle(
    options.binStyle,
    wallThicknessMm,
    {
      magnets: options.magnets,
      lipDesign: options.lipDesign,
      heightUnits,
    },
  );
  return configureBinShellCommand({
    id: options.id,
    unitsX,
    unitsY,
    heightUnits,
    wallThicknessMm,
    interiorWallThicknessMm,
    compartmentsX,
    compartmentsY,
    binStyle: options.binStyle,
    pocketOffsetMm,
    lipDesign: options.lipDesign,
    magnets: options.magnets,
    screws: false,
    labelSlot: options.labelSlot,
    labelStyle: options.labelStyle,
    labelLengthMm: options.labelLengthMm,
    frontSide: options.frontSide,
  });
}

export function binShellFeatures(doc: {
  features: Feature[];
}): Extract<Feature, { kind: "binShell" }>[] {
  return doc.features.filter(
    (f): f is Extract<Feature, { kind: "binShell" }> => f.kind === "binShell",
  );
}
