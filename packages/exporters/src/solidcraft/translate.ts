import type {
  BinFrontSide,
  StudioDocument,
  Tool,
  Transform2D,
} from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  clampCompartmentCount,
  clampFingerScoopRadiusMm,
  clampInteriorWallThicknessMm,
  clampWallThicknessMm,
  defaultBinLabelSide,
  footprintMm,
  heightMm,
  TOP_TEXT_EXTRUDE_MM,
  hasTopTextContent,
  isFullRectangleOccupancy,
  isTopText,
  normalizeOccupancy,
  oppositeBinFrontSide,
  sanitizeTopTextContent,
} from "@gridfinity-studio/gridfinity";

export type BinShell = Extract<
  StudioDocument["features"][number],
  { kind: "binShell" }
>;
export type Baseplate = Extract<
  StudioDocument["features"][number],
  { kind: "baseplate" }
>;

export type BinConfig = {
  title: string;
  gridSizeMm: number;
  heightUnitMm: number;
  magnetDiameterMm: number;
  magnetDepthMm: number;
  unitsX: number;
  unitsY: number;
  occupiedCells?: Array<{ col: number; row: number }>;
  heightUnits: number;
  wallThicknessMm: number;
  interiorWallThicknessMm: number;
  compartmentsX: number;
  compartmentsY: number;
  binStyle: BinShell["binStyle"];
  lipDesign: BinShell["lipDesign"];
  magnets: boolean;
  screws: boolean;
  labelSlot: boolean;
  labelStyle: BinShell["labelStyle"];
  labelLengthMm: number;
  frontSide: BinFrontSide;
  fingerScoop: boolean;
  fingerScoopSide: BinFrontSide;
  fingerScoopLengthMm: number;
  fingerScoopOffsetMm: number;
  fingerScoopRadiusMm: number;
  pocketOffsetMm: number;
  splitToBuildPlate: boolean;
  buildPlateWidthMm: number;
  buildPlateDepthMm: number;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  floorMinMm: number;
  scoopFloorMm: number;
  cavityTopMm: number;
  lipRaiseMm: number;
};

export type BaseplateConfig = {
  title: string;
  gridSizeMm: number;
  magnetDiameterMm: number;
  magnetDepthMm: number;
  columns: number;
  rows: number;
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
};

export function binShellOf(document: StudioDocument): BinShell | undefined {
  const feature = document.features.find((item) => item.kind === "binShell");
  return feature?.kind === "binShell" ? feature : undefined;
}

export function baseplateOf(document: StudioDocument): Baseplate | undefined {
  const feature = document.features.find((item) => item.kind === "baseplate");
  return feature?.kind === "baseplate" ? feature : undefined;
}

export function translateBin(
  document: StudioDocument,
  feature: BinShell,
): BinConfig {
  const wallThicknessMm = clampWallThicknessMm(
    feature.wallThicknessMm,
    feature.unitsX,
    feature.unitsY,
    document.gridfinity,
  );
  const interiorWallThicknessMm = clampInteriorWallThicknessMm(
    feature.interiorWallThicknessMm ?? 0.8,
    feature.unitsX,
    feature.unitsY,
    wallThicknessMm,
    document.gridfinity,
  );
  const compartmentsX = clampCompartmentCount(feature.compartmentsX ?? 1);
  const compartmentsY = clampCompartmentCount(feature.compartmentsY ?? 1);
  const outer = footprintMm(
    feature.unitsX,
    feature.unitsY,
    document.gridfinity,
  );
  const pocketOffsetMm = Math.max(0, feature.pocketOffsetMm ?? 1.2);
  const magnetFloor = feature.magnets
    ? document.gridfinity.magnetDepthMm + GRIDFINITY.magnetFloorMm
    : 0;
  const floorMinMm = Math.max(
    GRIDFINITY.baseThicknessMm + pocketOffsetMm,
    magnetFloor,
  );
  const scoopFloorMm = Math.min(
    Math.max(
      GRIDFINITY.baseThicknessMm + GRIDFINITY.binLiteFloorShellMm,
      magnetFloor,
    ),
    floorMinMm - 0.4,
  );
  const top = heightMm(feature.heightUnits, document.gridfinity);
  const lipH =
    feature.lipDesign === "default" ? GRIDFINITY.stackingLipHeightMm : 0;
  const lipRaiseMm = document.tools.some(
    (tool) =>
      isTopText(tool) &&
      hasTopTextContent(sanitizeTopTextContent(tool.topText?.content ?? tool.name)),
  )
    ? TOP_TEXT_EXTRUDE_MM
    : 0;
  const frontSide =
    feature.frontSide ??
    defaultBinLabelSide(
      feature.unitsX,
      feature.unitsY,
      compartmentsX,
      compartmentsY,
    );
  return {
    title: document.meta.title || "Bin",
    gridSizeMm: document.gridfinity.gridSizeMm,
    heightUnitMm: document.gridfinity.heightUnitMm,
    magnetDiameterMm: document.gridfinity.magnetDiameterMm,
    magnetDepthMm: document.gridfinity.magnetDepthMm,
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
    wallThicknessMm,
    interiorWallThicknessMm,
    compartmentsX,
    compartmentsY,
    binStyle: feature.binStyle,
    lipDesign: feature.lipDesign,
    magnets: feature.magnets,
    screws: feature.screws === true,
    labelSlot: feature.labelSlot === true,
    labelStyle: feature.labelStyle === "printed" ? "printed" : "tape12",
    labelLengthMm: feature.labelLengthMm ?? 0,
    frontSide,
    fingerScoop: feature.fingerScoop === true,
    fingerScoopSide:
      feature.fingerScoopSide ?? oppositeBinFrontSide(frontSide),
    fingerScoopLengthMm: feature.fingerScoopLengthMm ?? 0,
    fingerScoopOffsetMm: feature.fingerScoopOffsetMm ?? 0,
    fingerScoopRadiusMm: clampFingerScoopRadiusMm(
      feature.fingerScoopRadiusMm ?? GRIDFINITY.fingerScoopRadiusMm,
    ),
    pocketOffsetMm,
    splitToBuildPlate: feature.splitToBuildPlate === true,
    buildPlateWidthMm: feature.buildPlateWidthMm,
    buildPlateDepthMm: feature.buildPlateDepthMm,
    widthMm: outer.widthMm,
    depthMm: outer.depthMm,
    heightMm: top,
    floorMinMm,
    scoopFloorMm,
    cavityTopMm: top - lipH,
    lipRaiseMm,
  };
}

export function translateBaseplate(
  document: StudioDocument,
  feature: Baseplate,
): BaseplateConfig {
  return {
    title: document.meta.title || "Baseplate",
    gridSizeMm: document.gridfinity.gridSizeMm,
    magnetDiameterMm: document.gridfinity.magnetDiameterMm,
    magnetDepthMm: document.gridfinity.magnetDepthMm,
    columns: feature.unitsX,
    rows: feature.unitsY,
    magnets: feature.magnets === true,
    screws: feature.screws === true,
    ultralight: feature.ultralight === true,
    interconnects: feature.interconnects === true,
    peanutExtraCount: feature.peanutExtraCount ?? 0,
    splitToBuildPlate: feature.splitToBuildPlate === true,
    buildPlateWidthMm: feature.buildPlateWidthMm,
    buildPlateDepthMm: feature.buildPlateDepthMm,
    spacerWestMm: feature.spacerWestMm,
    spacerEastMm: feature.spacerEastMm,
    spacerSouthMm: feature.spacerSouthMm,
    spacerNorthMm: feature.spacerNorthMm,
  };
}

export function placementFor(
  document: StudioDocument,
  featureId: string,
  tool: Tool,
): Transform2D {
  const arrangement =
    document.arrangements.find((item) => item.targetFeatureId === featureId) ??
    document.arrangements[0];
  return (
    arrangement?.placements.find((item) => item.toolId === tool.id)?.transform ??
    tool.transform
  );
}

export function assetBytesFor(
  document: StudioDocument,
  tool: Tool,
  assetBytes: Record<string, ArrayBuffer | Uint8Array> | undefined,
): { kind: "stl" | "step"; bytes: Uint8Array; file: string } | undefined {
  if (!tool.sourceAssetId) {
    return undefined;
  }
  const asset = document.assets.find((item) => item.id === tool.sourceAssetId);
  if (!asset || (asset.kind !== "stl" && asset.kind !== "step")) {
    return undefined;
  }
  const raw =
    assetBytes?.[asset.uri] ??
    assetBytes?.[asset.id] ??
    assetBytes?.[tool.sourceAssetId];
  if (!raw) {
    return undefined;
  }
  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
  return {
    kind: asset.kind,
    bytes,
    file: asset.uri.split("/").pop() || `${asset.id}.${asset.kind}`,
  };
}
