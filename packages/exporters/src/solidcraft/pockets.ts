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
  fingerNotchDepthMm,
  isFingerNotch,
  isMeshTool,
  isTopText,
  meshBoundsForLayoutFace,
  meshFootprintPoints,
  meshPocketDepthMm,
  normalizeMeshCutoutMode,
} from "@gridfinity-studio/gridfinity";
import { lengthExpr, type SolidCraftBuilder } from "./document.js";
import { polygonSketch, xyPlane } from "./sketches.js";
import { placementFor, type BinConfig, type BinShell } from "./translate.js";

export type CutoutPocket = {
  points: Vec2[];
  holes: Vec2[][];
  depthMm: number;
  clearanceMm: number;
  placeX: number;
  placeY: number;
  rotationDeg: number;
};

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

function clipRingToRect(
  points: Vec2[],
  widthMm: number,
  depthMm: number,
): Vec2[] {
  const clipEdge = (
    ring: Vec2[],
    inside: (point: Vec2) => boolean,
    intersect: (a: Vec2, b: Vec2) => Vec2,
  ): Vec2[] => {
    if (ring.length === 0) {
      return ring;
    }
    const out: Vec2[] = [];
    for (let i = 0; i < ring.length; i += 1) {
      const current = ring[i]!;
      const previous = ring[(i + ring.length - 1) % ring.length]!;
      const currentIn = inside(current);
      const previousIn = inside(previous);
      if (currentIn) {
        if (!previousIn) {
          out.push(intersect(previous, current));
        }
        out.push(current);
      } else if (previousIn) {
        out.push(intersect(previous, current));
      }
    }
    return out;
  };
  const lerpX = (a: Vec2, b: Vec2, x: number): Vec2 => {
    const t = Math.abs(b.x - a.x) < 1e-12 ? 0 : (x - a.x) / (b.x - a.x);
    return { x, y: a.y + (b.y - a.y) * t };
  };
  const lerpY = (a: Vec2, b: Vec2, y: number): Vec2 => {
    const t = Math.abs(b.y - a.y) < 1e-12 ? 0 : (y - a.y) / (b.y - a.y);
    return { x: a.x + (b.x - a.x) * t, y };
  };
  let ring = points;
  ring = clipEdge(ring, (p) => p.x >= -1e-9, (a, b) => lerpX(a, b, 0));
  ring = clipEdge(ring, (p) => p.x <= widthMm + 1e-9, (a, b) => lerpX(a, b, widthMm));
  ring = clipEdge(ring, (p) => p.y >= -1e-9, (a, b) => lerpY(a, b, 0));
  ring = clipEdge(ring, (p) => p.y <= depthMm + 1e-9, (a, b) => lerpY(a, b, depthMm));
  return ring;
}

export function cutoutPockets(
  document: StudioDocument,
  feature: BinShell,
  config: BinConfig,
  clipFootprintMm?: { widthMm: number; depthMm: number },
): CutoutPocket[] {
  const pockets: CutoutPocket[] = [];
  const burialExtra = Math.max(0, feature.pocketOffsetMm ?? 0);
  for (const tool of document.tools) {
    if (isTopText(tool)) {
      continue;
    }
    const placement = placementFor(document, feature.id, tool);
    if (isMeshTool(tool) && normalizeMeshCutoutMode(tool.meshCutoutMode) === "3d") {
      continue;
    }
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
      const world = transformPolygon({ id: tool.id, points: local }, placement);
      const buried =
        normalizeMeshCutoutMode(tool.meshCutoutMode) === "2d"
          ? (tool.depthProfile.kind === "constant"
              ? Math.max(0.5, tool.depthProfile.depthMm)
              : depthForOutline(tool, 0)) + burialExtra
          : meshPocketDepthMm(bounds.sizeZ, 0) + burialExtra;
      pockets.push({
        points: clipFootprintMm
          ? clipRingToRect(
              world.points,
              clipFootprintMm.widthMm,
              clipFootprintMm.depthMm,
            )
          : world.points,
        holes: [],
        depthMm: buried,
        clearanceMm: tool.clearanceMm ?? 0,
        placeX: placement.translation.x,
        placeY: placement.translation.y,
        rotationDeg: placement.rotationDeg,
      });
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
      const holes = (world.holes ?? []).map((hole) =>
        clearance > 0 ? offsetPolygon(hole, -clearance) : hole,
      );
      const depth = isFingerNotch(tool)
        ? fingerNotchDepthMm(depthForOutline(tool, index))
        : depthForOutline(tool, index);
      const clipped = clipFootprintMm
        ? clipRingToRect(
            points,
            clipFootprintMm.widthMm,
            clipFootprintMm.depthMm,
          )
        : points;
      const clippedHoles = clipFootprintMm
        ? holes
            .map((hole) =>
              clipRingToRect(
                hole,
                clipFootprintMm.widthMm,
                clipFootprintMm.depthMm,
              ),
            )
            .filter((hole) => hole.length >= 3)
        : holes;
      pockets.push({
        points: clipped,
        holes: clippedHoles,
        depthMm: depth,
        clearanceMm: clearance,
        placeX: placement.translation.x,
        placeY: placement.translation.y,
        rotationDeg: placement.rotationDeg,
      });
    });
  }
  void config;
  return pockets.filter((pocket) => pocket.points.length >= 3);
}

export function appendPocketCuts(
  builder: SolidCraftBuilder,
  pockets: CutoutPocket[],
): void {
  pockets.forEach((pocket, pocketIndex) => {
    const n = pocketIndex + 1;
    builder.addParam(`PocketDepth${n}`, lengthExpr(Math.max(0.4, pocket.depthMm)), "mm");
    builder.addParam(`Clearance${n}`, lengthExpr(pocket.clearanceMm), "mm");
    builder.addParam(`Place${n}X`, lengthExpr(pocket.placeX), "mm");
    builder.addParam(`Place${n}Y`, lengthExpr(pocket.placeY), "mm");
    builder.addParam(`Place${n}Rot`, `${pocket.rotationDeg}`, "");
    const rad = (pocket.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const exprs = pocket.points.map((point, vertexIndex) => {
      const dx = point.x - pocket.placeX;
      const dy = point.y - pocket.placeY;
      const localX = dx * cos + dy * sin;
      const localY = -dx * sin + dy * cos;
      const xName = `Pocket${n}X${vertexIndex + 1}`;
      const yName = `Pocket${n}Y${vertexIndex + 1}`;
      builder.addParam(xName, lengthExpr(localX), "mm");
      builder.addParam(yName, lengthExpr(localY), "mm");
      return {
        x: `Place${n}X + ${xName} * cos(Place${n}Rot) - ${yName} * sin(Place${n}Rot)`,
        y: `Place${n}Y + ${xName} * sin(Place${n}Rot) + ${yName} * cos(Place${n}Rot)`,
      };
    });
    const holeExprs = pocket.holes.map((hole) =>
      hole.map((point) => {
        const dx = point.x - pocket.placeX;
        const dy = point.y - pocket.placeY;
        const localX = dx * cos + dy * sin;
        const localY = -dx * sin + dy * cos;
        return {
          x: `Place${n}X + (${localX}) * cos(Place${n}Rot) - (${localY}) * sin(Place${n}Rot)`,
          y: `Place${n}Y + (${localX}) * sin(Place${n}Rot) + (${localY}) * cos(Place${n}Rot)`,
        };
      }),
    );
    const sketch = polygonSketch(pocket.points, exprs, pocket.holes, holeExprs);
    const sketchId = builder.addFeature({
      name: `Pocket${n}Sketch`,
      type: "sketch",
      plane: xyPlane("Height - Lip * LipH + 1 mm"),
      sketch,
    });
    builder.addFeature({
      name: `Pocket${n}`,
      type: "extrude",
      sketch: sketchId,
      profiles: { type: "all" },
      extent: {
        distance: `PocketDepth${n} + 1 mm`,
        convention: "total_distance",
        direction: "negative",
      },
      operation: "cut",
    });
  });
}
