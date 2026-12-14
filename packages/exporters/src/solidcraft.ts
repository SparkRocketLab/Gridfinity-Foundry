import { strToU8, zipSync } from "fflate";
import {
  calibrationForTool,
  offsetPolygon,
  toolOutlinesInWorld,
  transformPolygon,
  type StudioDocument,
  type Tool,
  type Vec2,
} from "@gridfinity-studio/document";
import {
  isMeshTool,
  isTopText,
  meshBoundsForLayoutFace,
  meshFootprintPoints,
  meshPocketDepthMm,
  normalizeMeshCutoutMode,
} from "@gridfinity-studio/gridfinity";
import binTemplate from "./templates/bin.json" with { type: "json" };
import baseplateTemplate from "./templates/baseplate.json" with { type: "json" };

type SolidCraftParam = {
  name: string;
  expr: string;
  unit: string;
  model: boolean;
};

type SolidCraftFeature = {
  id?: number;
  name?: string;
  suppressed?: boolean;
  type?: string;
  param_names?: string[];
  plane?: unknown;
  sketch?: unknown;
  profiles?: unknown;
  extent?: unknown;
  operation?: string;
};

type SolidCraftDocument = {
  format: string;
  name: string;
  units: string;
  params: SolidCraftParam[];
  features: SolidCraftFeature[];
  next_id?: number;
};

type CutoutPocket = {
  points: Vec2[];
  depthMm: number;
};

function cloneTemplate(template: SolidCraftDocument): SolidCraftDocument {
  return JSON.parse(JSON.stringify(template)) as SolidCraftDocument;
}

function lengthExpr(mm: number): string {
  const rounded = Number(mm.toFixed(4));
  return `${Object.is(rounded, -0) ? "0" : String(rounded)} mm`;
}

function countExpr(value: number): string {
  return String(value);
}

function setParam(doc: SolidCraftDocument, name: string, expr: string): void {
  const param = doc.params.find((item) => item.name === name);
  if (!param) {
    throw new Error(`SolidCraft template is missing parameter ${name}`);
  }
  param.expr = expr;
}

function setSuppressed(
  doc: SolidCraftDocument,
  name: string,
  suppressed: boolean,
): void {
  const feature = doc.features.find((item) => item.name === name);
  if (!feature) {
    throw new Error(`SolidCraft template is missing feature ${name}`);
  }
  feature.suppressed = suppressed;
}

function addParam(
  doc: SolidCraftDocument,
  name: string,
  expr: string,
  unit: string,
): void {
  doc.params.push({ name, expr, unit, model: false });
}

function takeFeatureId(doc: SolidCraftDocument): number {
  const used = doc.features.reduce((max, feature) => Math.max(max, feature.id ?? 0), 0);
  const id = Math.max(doc.next_id ?? 1, used + 1);
  doc.next_id = id + 1;
  return id;
}

function ringPoints(points: Vec2[]): Vec2[] {
  const ring: Vec2[] = [];
  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      continue;
    }
    const previous = ring[ring.length - 1];
    if (
      previous &&
      Math.hypot(previous.x - point.x, previous.y - point.y) < 0.05
    ) {
      continue;
    }
    ring.push({ x: point.x, y: point.y });
  }
  if (ring.length > 2) {
    const first = ring[0]!;
    const last = ring[ring.length - 1]!;
    if (Math.hypot(first.x - last.x, first.y - last.y) < 0.05) {
      ring.pop();
    }
  }
  return ring;
}

function depthForOutline(tool: Tool, outlineIndex: number): number {
  const profile = tool.depthProfile;
  if (profile.kind === "constant") {
    return profile.depthMm;
  }
  if (profile.kind === "stepped") {
    const step = profile.steps.find((item) => item.outlineIndex === outlineIndex);
    return step?.depthMm ?? profile.steps[0]?.depthMm ?? 10;
  }
  return 10;
}

function placementFor(
  document: StudioDocument,
  featureId: string,
  tool: Tool,
) {
  const arrangement =
    document.arrangements.find((item) => item.targetFeatureId === featureId) ??
    document.arrangements[0];
  return (
    arrangement?.placements.find((item) => item.toolId === tool.id)?.transform ??
    tool.transform
  );
}

/** Traced outlines and mesh footprints, in bin millimeters. */
function cutoutPockets(
  document: StudioDocument,
  feature: Extract<StudioDocument["features"][number], { kind: "binShell" }>,
): CutoutPocket[] {
  const pockets: CutoutPocket[] = [];
  const burialExtra = Math.max(0, feature.pocketOffsetMm ?? 0);
  for (const tool of document.tools) {
    if (isTopText(tool)) {
      continue;
    }
    const placement = placementFor(document, feature.id, tool);
    if (isMeshTool(tool)) {
      const bounds = meshBoundsForLayoutFace(
        tool.meshBoundsMm ?? { sizeX: 10, sizeY: 10, sizeZ: 10 },
        tool.meshLayoutFace,
      );
      const outline = tool.outlines[0];
      const local =
        outline && outline.points.length >= 3
          ? outline.points
          : tool.meshSilhouetteMm && tool.meshSilhouetteMm.length >= 3
            ? tool.meshSilhouetteMm
            : meshFootprintPoints(bounds, tool.clearanceMm ?? 0);
      const world = transformPolygon(
        { id: tool.id, points: local },
        placement,
      );
      const buried =
        normalizeMeshCutoutMode(tool.meshCutoutMode) === "2d"
          ? (tool.depthProfile.kind === "constant"
              ? Math.max(0.5, tool.depthProfile.depthMm)
              : depthForOutline(tool, 0)) + burialExtra
          : meshPocketDepthMm(bounds.sizeZ, 0) + burialExtra;
      pockets.push({ points: world.points, depthMm: buried });
      continue;
    }
    const outlines = toolOutlinesInWorld(
      tool,
      calibrationForTool(tool, document.calibrations),
    );
    const clearance = tool.clearanceMm ?? 0;
    outlines.forEach((outline, index) => {
      const world = transformPolygon(outline, placement);
      const points =
        clearance > 0 ? offsetPolygon(world.points, clearance) : world.points;
      pockets.push({
        points,
        depthMm: depthForOutline(tool, index),
      });
    });
  }
  return pockets.filter((pocket) => ringPoints(pocket.points).length >= 3);
}

function appendPocketCuts(
  doc: SolidCraftDocument,
  pockets: CutoutPocket[],
): void {
  pockets.forEach((pocket, pocketIndex) => {
    const ring = ringPoints(pocket.points);
    const cutName = `TraceDepth${pocketIndex + 1}`;
    addParam(doc, cutName, lengthExpr(Math.max(0.4, pocket.depthMm)), "mm");
    const points: Array<{
      id: string;
      pos: number[];
      fixed: boolean;
      exprs?: { x: string; y: string };
    }> = [{ id: "origin", pos: [0, 0], fixed: true }];
    ring.forEach((point, vertexIndex) => {
      const xName = `Trace${pocketIndex + 1}X${vertexIndex + 1}`;
      const yName = `Trace${pocketIndex + 1}Y${vertexIndex + 1}`;
      addParam(doc, xName, lengthExpr(point.x), "mm");
      addParam(doc, yName, lengthExpr(point.y), "mm");
      points.push({
        id: `v${vertexIndex + 1}`,
        pos: [point.x, point.y],
        fixed: true,
        exprs: { x: xName, y: yName },
      });
    });
    const curves = ring.map((_, vertexIndex) => ({
      id: `l${vertexIndex + 1}`,
      type: "line",
      a: vertexIndex + 1,
      b: vertexIndex + 1 === ring.length ? 1 : vertexIndex + 2,
      construction: false,
    }));
    const sketchId = takeFeatureId(doc);
    doc.features.push({
      id: sketchId,
      name: `Pocket${pocketIndex + 1}Sketch`,
      suppressed: false,
      type: "sketch",
      plane: {
        type: "offset",
        base: { type: "origin", name: "XY" },
        distance: "Height",
      },
      sketch: {
        points,
        curves,
        constraints: [],
        counters: { a: 0, corner: 0, k: 0, l: ring.length, p: ring.length },
      },
    });
    doc.features.push({
      id: takeFeatureId(doc),
      name: `Pocket${pocketIndex + 1}`,
      suppressed: false,
      type: "extrude",
      sketch: sketchId,
      profiles: { type: "all" },
      extent: {
        distance: `Lip * LipH + ${cutName}`,
        convention: "total_distance",
        direction: "negative",
      },
      operation: "cut",
    });
  });
}

function packDesign(doc: SolidCraftDocument): Uint8Array {
  return zipSync({
    "container.json": strToU8(
      `${JSON.stringify({ format: "solidcraft-container/1" })}\n`,
    ),
    "document.json": strToU8(`${JSON.stringify(doc)}\n`),
  });
}

function writeBin(document: StudioDocument): Uint8Array {
  const feature = document.features.find((item) => item.kind === "binShell");
  if (!feature || feature.kind !== "binShell") {
    throw new Error("No bin available to export");
  }
  const doc = cloneTemplate(binTemplate as SolidCraftDocument);
  doc.name = document.meta.title || "Bin";
  setParam(doc, "Grid", lengthExpr(document.gridfinity.gridSizeMm));
  setParam(doc, "UnitsX", countExpr(feature.unitsX));
  setParam(doc, "UnitsY", countExpr(feature.unitsY));
  setParam(doc, "HeightUnits", countExpr(feature.heightUnits));
  setParam(doc, "Wall", lengthExpr(feature.wallThicknessMm));
  setParam(doc, "Floor", lengthExpr(feature.pocketOffsetMm ?? 1.2));
  setParam(doc, "Lip", feature.lipDesign === "none" ? "0" : "1");
  setParam(doc, "MagnetD", lengthExpr(document.gridfinity.magnetDiameterMm));
  setParam(doc, "MagnetDepth", lengthExpr(document.gridfinity.magnetDepthMm));
  const pockets = cutoutPockets(document, feature);
  const filled = feature.binStyle === "filled" || pockets.length > 0;
  setSuppressed(doc, "Cavity", filled);
  setSuppressed(doc, "MagnetHole", !feature.magnets);
  setSuppressed(doc, "MagnetHoles", !feature.magnets);
  setSuppressed(doc, "StackingLip", feature.lipDesign === "none");
  appendPocketCuts(doc, pockets);
  return packDesign(doc);
}

function writeBaseplate(document: StudioDocument): Uint8Array {
  const feature = document.features.find((item) => item.kind === "baseplate");
  if (!feature || feature.kind !== "baseplate") {
    throw new Error("No baseplate available to export");
  }
  const doc = cloneTemplate(baseplateTemplate as SolidCraftDocument);
  doc.name = document.meta.title || "Baseplate";
  setParam(doc, "Grid", lengthExpr(document.gridfinity.gridSizeMm));
  setParam(doc, "Columns", countExpr(feature.unitsX));
  setParam(doc, "Rows", countExpr(feature.unitsY));
  setParam(doc, "West", lengthExpr(feature.spacerWestMm));
  setParam(doc, "East", lengthExpr(feature.spacerEastMm));
  setParam(doc, "South", lengthExpr(feature.spacerSouthMm));
  setParam(doc, "North", lengthExpr(feature.spacerNorthMm));
  return packDesign(doc);
}

/** Parametric SolidCraft design for a bin, cutout, or baseplate. */
export function writeSolidCraft(document: StudioDocument): Uint8Array {
  if (document.features.some((feature) => feature.kind === "binShell")) {
    return writeBin(document);
  }
  if (document.features.some((feature) => feature.kind === "baseplate")) {
    return writeBaseplate(document);
  }
  throw new Error("SolidCraft export is available for bins and baseplates");
}
