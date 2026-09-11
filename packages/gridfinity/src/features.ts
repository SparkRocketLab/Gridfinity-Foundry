import type { Feature, LipDesign } from "@gridfinity-studio/document";
import { INSERT_POCKET_OFFSET_DEFAULT_MM } from "./insertHeight.js";
import { clampBuildPlateMm } from "./split.js";
import { GRIDFINITY, clampSpacerMm } from "./math.js";

const createId = (): string => {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `feat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
};

export type BinShellOptions = {
  unitsX: number;
  unitsY: number;
  heightUnits: number;
  wallThicknessMm?: number;
  lipDesign?: LipDesign;
  magnets?: boolean;
  pocketOffsetMm?: number;
  customGrid?: boolean;
  customGridSize?: boolean;
  id?: string;
};

export function buildBinShellFeature(options: BinShellOptions): Feature {
  return {
    id: options.id ?? createId(),
    kind: "binShell",
    unitsX: options.unitsX,
    unitsY: options.unitsY,
    heightUnits: options.heightUnits,
    wallThicknessMm:
      options.wallThicknessMm ?? GRIDFINITY.wallThicknessDefaultMm,
    lipDesign: options.lipDesign ?? "default",
    magnets: options.magnets ?? false,
    pocketOffsetMm:
      options.pocketOffsetMm ?? INSERT_POCKET_OFFSET_DEFAULT_MM,
    customGrid: options.customGrid === true,
    customGridSize: options.customGridSize === true,
  };
}

export type BaseplateOptions = {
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
