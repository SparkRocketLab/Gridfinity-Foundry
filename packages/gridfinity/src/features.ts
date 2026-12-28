import type {
  BinFrontSide,
  BinLabelStyle,
  BinStyle,
  Feature,
  LipDesign,
} from "@gridfinity-studio/document";
import { INSERT_POCKET_OFFSET_DEFAULT_MM } from "./insertHeight.js";
import { clampPeanutExtraCount } from "./interconnect.js";
import { clampBuildPlateMm } from "./split.js";
import {
  clampCompartmentCount,
  clampFingerScoopLengthMm,
  clampFingerScoopOffsetMm,
  clampFingerScoopRadiusMm,
  clampInteriorWallThicknessMm,
  clampLabelLengthMm,
  clampSpacerMm,
  clampUnitCount,
  clampWallThicknessMm,
  defaultBinLabelSide,
  floorThicknessForBinStyle,
  GRIDFINITY,
  oppositeBinFrontSide,
} from "./math.js";
import {
  isFullRectangleOccupancy,
  normalizeOccupancy,
} from "./occupancy.js";

const createId = (): string => {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `feat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
};

/** Default print bed for cutout / insert split-to-build-plate (mm). */
export const DEFAULT_INSERT_BUILD_PLATE_MM = 250;

/** Default outer wall thickness for standalone bins (mm). */
export const DEFAULT_BIN_WALL_THICKNESS_MM = 1.2;

/** Default divider wall thickness for standalone bins (mm). */
export const DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM = 0.8;

export type BinShellOptions = {
  unitsX: number;
  unitsY: number;
  occupiedCells?: Array<{ col: number; row: number }>;
  heightUnits: number;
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
  /** 0 = full side; positive = custom centered length (mm). */
  labelLengthMm?: number;
  frontSide?: BinFrontSide;
  fingerScoop?: boolean;
  fingerScoopSide?: BinFrontSide;
  /** 0 = full side; positive = custom length (mm). */
  fingerScoopLengthMm?: number;
  fingerScoopOffsetMm?: number;
  fingerScoopRadiusMm?: number;
  pocketOffsetMm?: number;
  customGrid?: boolean;
  customGridSize?: boolean;
  splitToBuildPlate?: boolean;
  buildPlateWidthMm?: number;
  buildPlateDepthMm?: number;
  id?: string;
};

function normalizeFrontSide(value: unknown): BinFrontSide {
  if (
    value === "north" ||
    value === "south" ||
    value === "east" ||
    value === "west"
  ) {
    return value;
  }
  return "south";
}

function normalizeBinStyle(value: unknown): BinStyle {
  if (value === "lightweight" || value === "filled") {
    return value;
  }
  return "normal";
}

function normalizeLabelStyle(value: unknown): BinLabelStyle {
  return value === "printed" ? "printed" : "tape12";
}

export function buildBinShellFeature(options: BinShellOptions): Feature {
  const unitsX = clampUnitCount(options.unitsX);
  const unitsY = clampUnitCount(options.unitsY);
  const compartmentsX = clampCompartmentCount(options.compartmentsX ?? 1);
  const compartmentsY = clampCompartmentCount(options.compartmentsY ?? 1);
  const defaultLabelSide = defaultBinLabelSide(
    unitsX,
    unitsY,
    compartmentsX,
    compartmentsY,
  );
  const wallThicknessMm = clampWallThicknessMm(
    options.wallThicknessMm ?? DEFAULT_BIN_WALL_THICKNESS_MM,
    unitsX,
    unitsY,
  );
  const binStyle = normalizeBinStyle(options.binStyle);
  const magnets = options.magnets ?? false;
  const lipDesign = options.lipDesign ?? "default";
  const heightUnits = options.heightUnits;
  const pocketOffsetMm =
    options.pocketOffsetMm ??
    (options.binStyle !== undefined
      ? floorThicknessForBinStyle(binStyle, wallThicknessMm, {
          magnets,
          lipDesign,
          heightUnits,
        })
      : INSERT_POCKET_OFFSET_DEFAULT_MM);
  return {
    id: options.id ?? createId(),
    kind: "binShell",
    unitsX,
    unitsY,
    ...(isFullRectangleOccupancy(unitsX, unitsY, options.occupiedCells)
      ? {}
      : {
          occupiedCells: normalizeOccupancy(
            unitsX,
            unitsY,
            options.occupiedCells,
          ),
        }),
    heightUnits,
    wallThicknessMm,
    interiorWallThicknessMm: clampInteriorWallThicknessMm(
      options.interiorWallThicknessMm ??
        DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
      unitsX,
      unitsY,
      wallThicknessMm,
    ),
    compartmentsX,
    compartmentsY,
    binStyle,
    lipDesign,
    magnets,
    screws: options.screws ?? false,
    labelSlot: options.labelSlot ?? false,
    labelStyle: normalizeLabelStyle(options.labelStyle),
    labelLengthMm: clampLabelLengthMm(options.labelLengthMm ?? 0),
    frontSide:
      options.frontSide !== undefined
        ? normalizeFrontSide(options.frontSide)
        : defaultLabelSide,
    fingerScoop: options.fingerScoop === true,
    fingerScoopSide: normalizeFrontSide(
      options.fingerScoopSide ??
        oppositeBinFrontSide(
          options.frontSide !== undefined
            ? normalizeFrontSide(options.frontSide)
            : defaultLabelSide,
        ),
    ),
    fingerScoopLengthMm: clampFingerScoopLengthMm(
      options.fingerScoopLengthMm ?? 0,
    ),
    fingerScoopOffsetMm: clampFingerScoopOffsetMm(
      options.fingerScoopOffsetMm ?? 0,
    ),
    fingerScoopRadiusMm: clampFingerScoopRadiusMm(
      options.fingerScoopRadiusMm ?? GRIDFINITY.fingerScoopRadiusMm,
    ),
    pocketOffsetMm,
    customGrid: options.customGrid === true,
    customGridSize: options.customGridSize === true,
    splitToBuildPlate: options.splitToBuildPlate === true,
    buildPlateWidthMm: clampBuildPlateMm(
      options.buildPlateWidthMm ?? DEFAULT_INSERT_BUILD_PLATE_MM,
    ),
    buildPlateDepthMm: clampBuildPlateMm(
      options.buildPlateDepthMm ?? DEFAULT_INSERT_BUILD_PLATE_MM,
    ),
  };
}

export type BaseplateOptions = {
  unitsX: number;
  unitsY: number;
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

/** Sensible default print bed when the UI has not set one yet. */
export const DEFAULT_BUILD_PLATE_MM = 220;

export function buildBaseplateFeature(options: BaseplateOptions): Feature {
  return {
    id: options.id ?? createId(),
    kind: "baseplate",
    unitsX: options.unitsX,
    unitsY: options.unitsY,
    magnets: options.magnets ?? false,
    screws: options.screws ?? false,
    ultralight: options.ultralight ?? false,
    interconnects: options.interconnects ?? false,
    peanutExtraCount: clampPeanutExtraCount(options.peanutExtraCount ?? 0),
    splitToBuildPlate: options.splitToBuildPlate ?? false,
    buildPlateWidthMm: clampBuildPlateMm(
      options.buildPlateWidthMm ?? DEFAULT_BUILD_PLATE_MM,
    ),
    buildPlateDepthMm: clampBuildPlateMm(
      options.buildPlateDepthMm ?? DEFAULT_BUILD_PLATE_MM,
    ),
    spacerWestMm: clampSpacerMm(options.spacerWestMm ?? 0),
    spacerEastMm: clampSpacerMm(options.spacerEastMm ?? 0),
    spacerSouthMm: clampSpacerMm(options.spacerSouthMm ?? 0),
    spacerNorthMm: clampSpacerMm(options.spacerNorthMm ?? 0),
  };
}

/** Fill missing split fields on older baseplate features. */
export function normalizeBaseplateFeature(feature: Feature): Feature {
  if (feature.kind !== "baseplate") {
    return feature;
  }
  return buildBaseplateFeature({
    id: feature.id,
    unitsX: feature.unitsX,
    unitsY: feature.unitsY,
    magnets: feature.magnets,
    screws:
      "screws" in feature && typeof feature.screws === "boolean"
        ? feature.screws
        : false,
    ultralight:
      "ultralight" in feature && typeof feature.ultralight === "boolean"
        ? feature.ultralight
        : false,
    interconnects:
      "interconnects" in feature && typeof feature.interconnects === "boolean"
        ? feature.interconnects
        : false,
    peanutExtraCount:
      "peanutExtraCount" in feature && typeof feature.peanutExtraCount === "number"
        ? feature.peanutExtraCount
        : 0,
    splitToBuildPlate:
      "splitToBuildPlate" in feature &&
      typeof feature.splitToBuildPlate === "boolean"
        ? feature.splitToBuildPlate
        : false,
    buildPlateWidthMm:
      "buildPlateWidthMm" in feature &&
      typeof feature.buildPlateWidthMm === "number"
        ? feature.buildPlateWidthMm
        : DEFAULT_BUILD_PLATE_MM,
    buildPlateDepthMm:
      "buildPlateDepthMm" in feature &&
      typeof feature.buildPlateDepthMm === "number"
        ? feature.buildPlateDepthMm
        : DEFAULT_BUILD_PLATE_MM,
    spacerWestMm:
      "spacerWestMm" in feature && typeof feature.spacerWestMm === "number"
        ? feature.spacerWestMm
        : 0,
    spacerEastMm:
      "spacerEastMm" in feature && typeof feature.spacerEastMm === "number"
        ? feature.spacerEastMm
        : 0,
    spacerSouthMm:
      "spacerSouthMm" in feature && typeof feature.spacerSouthMm === "number"
        ? feature.spacerSouthMm
        : 0,
    spacerNorthMm:
      "spacerNorthMm" in feature && typeof feature.spacerNorthMm === "number"
        ? feature.spacerNorthMm
        : 0,
  });
}

export type LabelPlateOptions = {
  parentFeatureId: string;
  text: string;
  heightMm?: number;
  id?: string;
};

export function buildLabelPlateFeature(options: LabelPlateOptions): Feature {
  return {
    id: options.id ?? createId(),
    kind: "labelPlate",
    parentFeatureId: options.parentFeatureId,
    text: options.text,
    heightMm: options.heightMm ?? 11,
  };
}

export type CavitySubtractOptions = {
  parentFeatureId: string;
  toolId: string;
  placementId?: string;
  id?: string;
};

export function buildCavitySubtractFeature(
  options: CavitySubtractOptions,
): Feature {
  return {
    id: options.id ?? createId(),
    kind: "cavitySubtract",
    parentFeatureId: options.parentFeatureId,
    toolId: options.toolId,
    placementId: options.placementId,
  };
}
