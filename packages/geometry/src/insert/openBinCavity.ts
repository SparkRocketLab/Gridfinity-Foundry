import type { BinFrontSide, BinStyle, Vec2 } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  clampCompartmentCount,
  clampInteriorWallThicknessMm,
  clampWallThicknessMm,
  footprintMm,
  heightMm,
} from "@gridfinity-studio/gridfinity";
import {
  rectRingWithCornerRadii,
  roundedRectRing,
} from "../baseplate/meshBuilder.js";
import { cavityTopZForLip } from "./stackingLip.js";
import type { InsertMeshParams, PocketRegion } from "./buildInsertMesh.js";
import {
  ALL_LIP_SIDES,
  cornerRadiiForLipSides,
  hasAllLipSides,
  insetCornerRadii,
  type CornerRadiiMm,
} from "./lipSides.js";

export type BinFloorStack = {
  baseZ: number;
  floorMin: number;
  cavityTopZ: number;
  topZ: number;
  widthMm: number;
  depthMm: number;
  radius: number;
  wallThicknessMm: number;
  interiorWallThicknessMm: number;
  compartmentsX: number;
  compartmentsY: number;
  binStyle: BinStyle;
};

/** Shared vertical stack for open-bin / insert tray floors. */
export function binFloorStack(params: InsertMeshParams): BinFloorStack {
  const outer = footprintMm(params.unitsX, params.unitsY, params.profile);
  const shrink = params.tray ? 0 : 0.8;
  const widthMm = outer.widthMm - shrink;
  const depthMm = outer.depthMm - shrink;
  const topZ = heightMm(params.heightUnits, params.profile);
  const lipDesign = params.lipDesign ?? "none";
  const cavityTopZ = cavityTopZForLip(topZ, lipDesign);
  const baseZ = params.tray ? GRIDFINITY.baseThicknessMm : 0;
  const pocketOffsetMm = Math.max(0, params.pocketOffsetMm ?? 0);
  const floorMin = Math.max(
    baseZ + pocketOffsetMm,
    params.magnets ? GRIDFINITY.magnetDepthMm + GRIDFINITY.magnetFloorMm : 0,
  );
  const wallThicknessMm = clampWallThicknessMm(
    params.wallThicknessMm,
    params.unitsX,
    params.unitsY,
    params.profile,
  );
  const interiorWallThicknessMm = clampInteriorWallThicknessMm(
    params.interiorWallThicknessMm ?? 0.8,
    params.unitsX,
    params.unitsY,
    wallThicknessMm,
    params.profile,
  );
  const radius = Math.min(
    GRIDFINITY.socketCornerRadiusMm,
    widthMm / 4,
    depthMm / 4,
  );
  return {
    baseZ,
    floorMin,
    cavityTopZ,
    topZ,
    widthMm,
    depthMm,
    radius,
    wallThicknessMm,
    interiorWallThicknessMm,
    compartmentsX: clampCompartmentCount(params.compartmentsX ?? 1),
    compartmentsY: clampCompartmentCount(params.compartmentsY ?? 1),
    binStyle: params.binStyle === "lightweight" ? "lightweight" : "normal",
  };
}

/** Interior opening ring inset by wall thickness from the outer footprint. */
export function openBinCavityRing(
  widthMm: number,
  depthMm: number,
  radius: number,
  wallThicknessMm: number,
  corners?: CornerRadiiMm,
): Vec2[] {
  const wall = Math.max(GRIDFINITY.wallThicknessMinMm, wallThicknessMm);
  const innerW = Math.max(
    GRIDFINITY.interiorClearanceMinMm,
    widthMm - 2 * wall,
  );
  const innerD = Math.max(
    GRIDFINITY.interiorClearanceMinMm,
    depthMm - 2 * wall,
  );
  if (corners) {
    return rectRingWithCornerRadii(
      widthMm / 2,
      depthMm / 2,
      innerW,
      innerD,
      insetCornerRadii(corners, wall),
      0,
      4,
    ).map((p) => ({ x: p.x, y: p.y }));
  }
  const innerR = Math.max(0.4, Math.min(radius - wall, innerW / 4, innerD / 4));
  return roundedRectRing(
    widthMm / 2,
    depthMm / 2,
    innerW,
    innerD,
    innerR,
    0,
    4,
  ).map((p) => ({ x: p.x, y: p.y }));
}

function compartmentRect(
  x0: number,
  y0: number,
  widthMm: number,
  depthMm: number,
  radius: number,
): Vec2[] {
  const r = Math.max(0.3, Math.min(radius, widthMm / 4, depthMm / 4));
  return roundedRectRing(
    x0 + widthMm / 2,
    y0 + depthMm / 2,
    widthMm,
    depthMm,
    r,
    0,
    4,
  ).map((p) => ({ x: p.x, y: p.y }));
}

/**
 * Open-bin pockets: one cavity, or a compartment grid with interior walls.
 * Tool cutouts keep the solid-insert path so existing Cutout behavior is preserved.
 */
export function pocketsWithOpenBinCavity(
  params: InsertMeshParams,
): PocketRegion[] {
  const existing = params.pockets.filter((p) => p.points.length >= 3);
  if (existing.length > 0) {
    return existing;
  }
  const stack = binFloorStack(params);
  const depthMm = Math.max(0.4, stack.cavityTopZ - stack.floorMin);
  const lipSides = params.lipSides ?? ALL_LIP_SIDES;
  const corners = hasAllLipSides(lipSides)
    ? undefined
    : cornerRadiiForLipSides(lipSides, stack.radius);

  if (stack.compartmentsX <= 1 && stack.compartmentsY <= 1) {
    return [
      {
        points: openBinCavityRing(
          stack.widthMm,
          stack.depthMm,
          stack.radius,
          stack.wallThicknessMm,
          corners,
        ),
        depthMm,
        role: "pocket",
      },
    ];
  }

  const outerWall = stack.wallThicknessMm;
  const innerWall = stack.interiorWallThicknessMm;
  const innerW = Math.max(
    GRIDFINITY.interiorClearanceMinMm,
    stack.widthMm - 2 * outerWall,
  );
  const innerD = Math.max(
    GRIDFINITY.interiorClearanceMinMm,
    stack.depthMm - 2 * outerWall,
  );
  const cellW =
    (innerW - (stack.compartmentsX - 1) * innerWall) / stack.compartmentsX;
  const cellD =
    (innerD - (stack.compartmentsY - 1) * innerWall) / stack.compartmentsY;
  if (cellW < 4 || cellD < 4) {
    return [
      {
        points: openBinCavityRing(
          stack.widthMm,
          stack.depthMm,
          stack.radius,
          stack.wallThicknessMm,
          corners,
        ),
        depthMm,
        role: "pocket",
      },
    ];
  }

  const pockets: PocketRegion[] = [];
  const cornerR = Math.max(0.4, stack.radius - outerWall);
  for (let col = 0; col < stack.compartmentsX; col += 1) {
    for (let row = 0; row < stack.compartmentsY; row += 1) {
      const x0 = outerWall + col * (cellW + innerWall);
      const y0 = outerWall + row * (cellD + innerWall);
      pockets.push({
        points: compartmentRect(x0, y0, cellW, cellD, cornerR),
        depthMm,
        role: "pocket",
      });
    }
  }
  return pockets;
}

/** How far the lightweight underside scoop stops below the cavity floor. */
export function liteUndersideTopZ(floorMin: number): number {
  return Math.max(
    0.4,
    floorMin - GRIDFINITY.binLiteFloorShellMm,
  );
}

export type LabelSlotBox = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
};

/** Axis-aligned cutter for a front-wall label slot. */
export function labelSlotBox(
  widthMm: number,
  depthMm: number,
  cavityTopZ: number,
  frontSide: BinFrontSide = "south",
): LabelSlotBox {
  const height = GRIDFINITY.labelSlotHeightMm;
  const cut = GRIDFINITY.labelSlotDepthMm;
  const inset = GRIDFINITY.labelSlotSideInsetMm;
  const minZ = Math.max(0, cavityTopZ - height);
  const maxZ = cavityTopZ + 0.2;
  switch (frontSide) {
    case "north":
      return {
        minX: inset,
        maxX: widthMm - inset,
        minY: depthMm - cut,
        maxY: depthMm + 0.2,
        minZ,
        maxZ,
      };
    case "east":
      return {
        minX: widthMm - cut,
        maxX: widthMm + 0.2,
        minY: inset,
        maxY: depthMm - inset,
        minZ,
        maxZ,
      };
    case "west":
      return {
        minX: -0.2,
        maxX: cut,
        minY: inset,
        maxY: depthMm - inset,
        minZ,
        maxZ,
      };
    case "south":
    default:
      return {
        minX: inset,
        maxX: widthMm - inset,
        minY: -0.2,
        maxY: cut,
        minZ,
        maxZ,
      };
  }
}
