import type { Feature, StudioDocument, Tool } from "@gridfinity-studio/document";
import {
  baseplateSizeMm,
  footprintMm,
  heightMm,
  isFullRectangleOccupancy,
  normalizeOccupancy,
} from "@gridfinity-studio/gridfinity";

export type DesignDiagnostic = {
  message: string;
  severity: "error" | "warning";
};

export type PocketSummary = {
  id: string;
  name: string;
  kind: string;
  depthMm: number;
  xMm: number;
  yMm: number;
};

export type FeatureSummary =
  | {
      kind: "binShell";
      id: string;
      unitsX: number;
      unitsY: number;
      occupiedCells?: Array<{ col: number; row: number }>;
      heightUnits: number;
      widthMm: number;
      depthMm: number;
      heightMm: number;
      magnets: boolean;
      lipDesign: string;
      binStyle: string;
      wallThicknessMm: number;
      interiorWallThicknessMm: number;
      compartmentsX: number;
      compartmentsY: number;
      labelSlot: boolean;
      labelStyle: string;
      labelLengthMm: number;
      frontSide: string;
      fingerScoop: boolean;
      fingerScoopSide: string;
      fingerScoopLengthMm: number;
      fingerScoopOffsetMm: number;
      fingerScoopRadiusMm: number;
    }
  | {
      kind: "baseplate";
      id: string;
      unitsX: number;
      unitsY: number;
      widthMm: number;
      depthMm: number;
      magnets: boolean;
      screws: boolean;
      ultralight: boolean;
      interconnects: boolean;
      peanutExtraCount: number;
      splitToBuildPlate: boolean;
      buildPlateWidthMm: number;
      buildPlateDepthMm: number;
      spacerWestMm: number;
      spacerEastMm: number;
      spacerSouthMm: number;
      spacerNorthMm: number;
    }
  | {
      kind: string;
      id: string;
    };

export type DesignSummary = {
  path: string;
  id: string;
  title: string;
  schemaVersion: number;
  gridSizeMm: number;
  heightUnitMm: number;
  features: FeatureSummary[];
  pockets: PocketSummary[];
  diagnostics?: DesignDiagnostic[];
  meshCount?: number;
  solidCount?: number;
  migrated?: boolean;
};

function pocketKind(tool: Tool): string {
  if (tool.builtinShape) {
    return tool.builtinShape;
  }
  if (tool.meshBoundsMm) {
    return "mesh";
  }
  return "outline";
}

function pocketDepthMm(tool: Tool): number {
  if (tool.depthProfile.kind === "constant") {
    return tool.depthProfile.depthMm;
  }
  return 0;
}

function summarizeFeature(
  feature: Feature,
  document: StudioDocument,
): FeatureSummary {
  if (feature.kind === "binShell") {
    const footprint = footprintMm(
      feature.unitsX,
      feature.unitsY,
      document.gridfinity,
    );
    return {
      kind: "binShell",
      id: feature.id,
      unitsX: feature.unitsX,
      unitsY: feature.unitsY,
      occupiedCells: isFullRectangleOccupancy(
        feature.unitsX,
        feature.unitsY,
        feature.occupiedCells,
      )
        ? undefined
        : normalizeOccupancy(
            feature.unitsX,
            feature.unitsY,
            feature.occupiedCells,
          ),
      heightUnits: feature.heightUnits,
      widthMm: footprint.widthMm,
      depthMm: footprint.depthMm,
      heightMm: heightMm(feature.heightUnits, document.gridfinity),
      magnets: feature.magnets,
      lipDesign: feature.lipDesign,
      binStyle: feature.binStyle,
      wallThicknessMm: feature.wallThicknessMm,
      interiorWallThicknessMm: feature.interiorWallThicknessMm,
      compartmentsX: feature.compartmentsX,
      compartmentsY: feature.compartmentsY,
      labelSlot: feature.labelSlot,
      labelStyle: feature.labelStyle,
      labelLengthMm: feature.labelLengthMm,
      frontSide: feature.frontSide,
      fingerScoop: feature.fingerScoop,
      fingerScoopSide: feature.fingerScoopSide,
      fingerScoopLengthMm: feature.fingerScoopLengthMm,
      fingerScoopOffsetMm: feature.fingerScoopOffsetMm,
      fingerScoopRadiusMm: feature.fingerScoopRadiusMm,
    };
  }
  if (feature.kind === "baseplate") {
    const size = baseplateSizeMm(
      feature.unitsX,
      feature.unitsY,
      document.gridfinity,
    );
    return {
      kind: "baseplate",
      id: feature.id,
      unitsX: feature.unitsX,
      unitsY: feature.unitsY,
      widthMm: size.widthMm,
      depthMm: size.depthMm,
      magnets: feature.magnets,
      screws: feature.screws,
      ultralight: feature.ultralight,
      interconnects: feature.interconnects,
      peanutExtraCount: feature.peanutExtraCount,
      splitToBuildPlate: feature.splitToBuildPlate,
      buildPlateWidthMm: feature.buildPlateWidthMm,
      buildPlateDepthMm: feature.buildPlateDepthMm,
      spacerWestMm: feature.spacerWestMm,
      spacerEastMm: feature.spacerEastMm,
      spacerSouthMm: feature.spacerSouthMm,
      spacerNorthMm: feature.spacerNorthMm,
    };
  }
  return { kind: feature.kind, id: feature.id };
}

export function summarizeDocument(
  filePath: string,
  document: StudioDocument,
): DesignSummary {
  return {
    path: filePath,
    id: document.id,
    title: document.meta.title,
    schemaVersion: document.schemaVersion,
    gridSizeMm: document.gridfinity.gridSizeMm,
    heightUnitMm: document.gridfinity.heightUnitMm,
    features: document.features.map((feature) =>
      summarizeFeature(feature, document),
    ),
    pockets: document.tools.map((tool) => ({
      id: tool.id,
      name: tool.name,
      kind: pocketKind(tool),
      depthMm: pocketDepthMm(tool),
      xMm: tool.transform.translation.x,
      yMm: tool.transform.translation.y,
    })),
  };
}
