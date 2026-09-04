import type { Feature } from "@gridfinity-studio/document";
import { GRIDFINITY } from "./math.js";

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
  stackingLip?: boolean;
  magnets?: boolean;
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
    stackingLip: options.stackingLip ?? true,
    magnets: options.magnets ?? false,
  };
}

export type BaseplateOptions = {
  unitsX: number;
  unitsY: number;
  magnets?: boolean;
  id?: string;
};

export function buildBaseplateFeature(options: BaseplateOptions): Feature {
  return {
    id: options.id ?? createId(),
    kind: "baseplate",
    unitsX: options.unitsX,
    unitsY: options.unitsY,
    magnets: options.magnets ?? true,
  };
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
