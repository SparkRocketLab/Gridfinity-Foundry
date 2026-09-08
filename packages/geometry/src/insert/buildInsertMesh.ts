import type {
  Feature,
  GridfinityProfile,
  StudioDocument,
  Tool,
  Vec2,
} from "@gridfinity-studio/document";
import {
  calibrationForTool,
  offsetPolygon,
  toolOutlinesInWorld,
  transformPolygon,
} from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  INSERT_POCKET_OFFSET_DEFAULT_MM,
  cellCenterMm,
  footprintMm,
  heightMm,
  magnetCentersInCell,
} from "@gridfinity-studio/gridfinity";
import {
  MeshBuilder,
  roundedRectRing,
  type BuiltMesh,
} from "../baseplate/meshBuilder.js";
import { addPolygonFace, addVerticalWalls } from "./faces.js";

export type PocketRegion = {
  points: Vec2[];
  depthMm: number;
};

export type InsertMeshParams = {
  unitsX: number;
  unitsY: number;
  heightUnits: number;
  profile: GridfinityProfile;
  magnets: boolean;
  /** True = Gridfinity tray with male bases. False = drop-in slab. */
  tray: boolean;
  wallThicknessMm: number;
  pocketOffsetMm?: number;
  pockets: PocketRegion[];
};

function outerRing(
  widthMm: number,
  depthMm: number,
  radius: number,
): Vec2[] {
  return roundedRectRing(
    widthMm / 2,
    depthMm / 2,
    widthMm,
    depthMm,
    radius,
    0,
    4,
  ).map((p) => ({ x: p.x, y: p.y }));
}

function depthForOutline(tool: Tool, outlineIndex: number): number {
  const profile = tool.depthProfile;
  if (profile.kind === "constant") {
    return profile.depthMm;
  }
  if (profile.kind === "stepped") {
    const step = profile.steps.find((s) => s.outlineIndex === outlineIndex);
    if (step) {
      return step.depthMm;
    }
    const first = profile.steps[0];
    return first?.depthMm ?? 10;
  }
  return 10;
}

export function pocketsFromDocument(
  document: StudioDocument,
  bin: Extract<Feature, { kind: "binShell" }>,
): PocketRegion[] {
  const pockets: PocketRegion[] = [];
  const arrangement = document.arrangements.find(
    (a) => a.targetFeatureId === bin.id,
  ) ?? document.arrangements[0];

  for (const tool of document.tools) {
    const placement = arrangement?.placements.find((p) => p.toolId === tool.id);
    const transform = placement?.transform ?? tool.transform;
    const clearance = tool.clearanceMm ?? 0;
    const outlines = toolOutlinesInWorld(
      tool,
      calibrationForTool(tool, document.calibrations),
    );
    outlines.forEach((outline, index) => {
      const world = transformPolygon(outline, transform);
      pockets.push({
        points: offsetPolygon(world.points, clearance),
        depthMm: depthForOutline(tool, index),
      });
    });
  }
  return pockets;
}

export function buildInsertMesh(params: InsertMeshParams): BuiltMesh {
  const { unitsX, unitsY, heightUnits, profile, magnets, tray } = params;
  const outer = footprintMm(unitsX, unitsY, profile);
  const shrink = tray ? 0 : 0.8;
  const widthMm = outer.widthMm - shrink;
  const depthMm = outer.depthMm - shrink;
  const topZ = heightMm(heightUnits, profile);
  const baseZ = tray ? GRIDFINITY.baseThicknessMm : 0;
  const pocketOffsetMm = Math.max(
    0,
    params.pocketOffsetMm ?? INSERT_POCKET_OFFSET_DEFAULT_MM,
  );
  const floorMin = Math.max(
    baseZ + pocketOffsetMm,
    magnets ? GRIDFINITY.magnetDepthMm + GRIDFINITY.magnetFloorMm : 0,
  );
  const radius = Math.min(GRIDFINITY.socketCornerRadiusMm, widthMm / 4, depthMm / 4);
  const rim = outerRing(widthMm, depthMm, radius);

  const mb = new MeshBuilder();

  if (tray) {
    const pitch = profile.gridSizeMm;
    const cupBottom = pitch - 2 * (GRIDFINITY.socketBigTaperMm + GRIDFINITY.binClearanceMm / 2);
    const cupTop = pitch - GRIDFINITY.binClearanceMm;
    for (let col = 0; col < unitsX; col += 1) {
      for (let row = 0; row < unitsY; row += 1) {
        const c = cellCenterMm(col, row, profile);
        const cx = c.x - GRIDFINITY.binClearanceMm / 2;
        const cy = c.y - GRIDFINITY.binClearanceMm / 2;
        const bottom = roundedRectRing(
          cx,
          cy,
          cupBottom,
          cupBottom,
          Math.max(GRIDFINITY.socketCornerRadiusMm - GRIDFINITY.socketBigTaperMm, 0.8),
          0,
          4,
        );
        const top = roundedRectRing(
          cx,
          cy,
          cupTop,
          cupTop,
          GRIDFINITY.socketCornerRadiusMm,
          baseZ,
          4,
        );
        mb.addLoftClosed(bottom, top, false);
        addPolygonFace(
          mb,
          bottom.map((p) => ({ x: p.x, y: p.y })),
          0,
          magnets
            ? magnetCentersInCell(profile).map((m) => {
                const hole = roundedRectRing(
                  cx + m.x,
                  cy + m.y,
                  profile.magnetDiameterMm,
                  profile.magnetDiameterMm,
                  profile.magnetDiameterMm / 2,
                  0,
                  6,
                );
                return hole.map((p) => ({ x: p.x, y: p.y }));
              })
            : [],
          false,
        );
        if (magnets) {
          for (const m of magnetCentersInCell(profile)) {
            const hole = roundedRectRing(
              cx + m.x,
              cy + m.y,
              profile.magnetDiameterMm,
              profile.magnetDiameterMm,
              profile.magnetDiameterMm / 2,
              0,
              6,
            ).map((p) => ({ x: p.x, y: p.y }));
            addVerticalWalls(mb, hole, 0, profile.magnetDepthMm, true);
            addPolygonFace(mb, hole, profile.magnetDepthMm, [], true);
          }
        }
      }
    }
    addVerticalWalls(mb, rim, 0, baseZ, false);
  }

  const pockets = params.pockets
    .filter((p) => p.points.length >= 3)
    .map((p) => ({
      ...p,
      depthMm: Math.min(Math.max(p.depthMm, 0.4), Math.max(0.4, topZ - floorMin)),
    }));

  addVerticalWalls(mb, rim, baseZ, topZ, false);
  addPolygonFace(
    mb,
    rim,
    topZ,
    pockets.map((p) => p.points),
    true,
  );
  if (!tray) {
    addPolygonFace(mb, rim, 0, [], false);
  } else {
    addPolygonFace(mb, rim, baseZ, [], true);
  }

  for (const pocket of pockets) {
    const floorZ = topZ - pocket.depthMm;
    addVerticalWalls(mb, pocket.points, floorZ, topZ, true);
    addPolygonFace(mb, pocket.points, floorZ, [], true);
  }

  return mb.build();
}
