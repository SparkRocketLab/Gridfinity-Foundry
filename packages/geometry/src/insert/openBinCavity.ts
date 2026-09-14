import type { BinFrontSide, BinStyle, Vec2 } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  cellCenterMm,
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
  /** Deepest floor inside lightweight top scoops (below rib tops). */
  scoopFloorZ: number;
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
  const magnetFloor = params.magnets
    ? GRIDFINITY.magnetDepthMm + GRIDFINITY.magnetFloorMm
    : 0;
  const floorMin = Math.max(baseZ + pocketOffsetMm, magnetFloor);
  const scoopFloorZ = Math.max(
    baseZ + GRIDFINITY.binLiteFloorShellMm,
    magnetFloor,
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
    scoopFloorZ: Math.min(scoopFloorZ, floorMin - 0.4),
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

function openBinMainPockets(
  stack: BinFloorStack,
  corners: CornerRadiiMm | undefined,
): PocketRegion[] {
  const depthMm = Math.max(0.4, stack.cavityTopZ - stack.floorMin);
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

/**
 * Per Gridfinity cell, cut a deeper top-side scoop so the cavity floor is not flat.
 * Ribs remain along the grid / outer walls; scoop walls chamfer inward so rib
 * tops keep wall thickness while the floor steps down.
 */
export type LightweightScoopSpec = {
  /** Opening in the rib floor (larger). */
  topPoints: Vec2[];
  /** Floor of the scoop (smaller, after chamfer inset). */
  bottomPoints: Vec2[];
  /** Matching 3D rings for mesh lofts (same vertex count). */
  topRing: Array<{ x: number; y: number; z: number }>;
  bottomRing: Array<{ x: number; y: number; z: number }>;
  ribZ: number;
  scoopZ: number;
};

function scoopOutline(
  cx: number,
  cy: number,
  size: number,
  radius: number,
  z: number,
  segmentsPerCorner: number,
): Array<{ x: number; y: number; z: number }> {
  return roundedRectRing(cx, cy, size, size, radius, z, segmentsPerCorner);
}

function clippedScoopOutline(
  x0: number,
  y0: number,
  widthMm: number,
  depthMm: number,
  radius: number,
  z: number,
  segmentsPerCorner: number,
): Array<{ x: number; y: number; z: number }> {
  const r = Math.max(0.3, Math.min(radius, widthMm / 4, depthMm / 4));
  return roundedRectRing(
    x0 + widthMm / 2,
    y0 + depthMm / 2,
    widthMm,
    depthMm,
    r,
    z,
    segmentsPerCorner,
  );
}

export function lightweightScoopSpecs(
  params: InsertMeshParams,
  stack: BinFloorStack,
): LightweightScoopSpec[] {
  if (stack.binStyle !== "lightweight" || !params.tray) {
    return [];
  }
  const ribZ = stack.floorMin;
  const scoopZ = stack.scoopFloorZ;
  const relief = ribZ - scoopZ;
  if (relief < 0.6) {
    return [];
  }
  const pitch = params.profile.gridSizeMm;
  const cupTop = pitch - GRIDFINITY.binClearanceMm;
  // Rib top width between cells stays ≥ wall thickness; chamfer only insets the floor.
  const rib = Math.max(stack.wallThicknessMm, GRIDFINITY.wallThicknessMinMm);
  const topSize = Math.max(8, cupTop - 2 * rib);
  const chamfer = Math.min(
    GRIDFINITY.binLiteRibChamferMm,
    relief * 0.85,
    Math.max(0.4, (topSize - 8) / 2),
  );
  const bottomSize = Math.max(6, topSize - 2 * chamfer);
  const topR = Math.max(0.5, GRIDFINITY.socketCornerRadiusMm - rib);
  const bottomR = Math.max(0.4, topR - chamfer * 0.5);
  const segments = 4;
  const specs: LightweightScoopSpec[] = [];
  const wallInset = stack.wallThicknessMm + 0.4;

  for (let col = 0; col < params.unitsX; col += 1) {
    for (let row = 0; row < params.unitsY; row += 1) {
      const c = cellCenterMm(col, row, params.profile);
      const cx = c.x - GRIDFINITY.binClearanceMm / 2;
      const cy = c.y - GRIDFINITY.binClearanceMm / 2;
      const fits =
        cx - topSize / 2 >= stack.wallThicknessMm - 0.2 &&
        cy - topSize / 2 >= stack.wallThicknessMm - 0.2 &&
        cx + topSize / 2 <= stack.widthMm - stack.wallThicknessMm + 0.2 &&
        cy + topSize / 2 <= stack.depthMm - stack.wallThicknessMm + 0.2;

      let topRing: Array<{ x: number; y: number; z: number }>;
      let bottomRing: Array<{ x: number; y: number; z: number }>;
      if (fits) {
        topRing = scoopOutline(cx, cy, topSize, topR, ribZ, segments);
        bottomRing = scoopOutline(cx, cy, bottomSize, bottomR, scoopZ, segments);
      } else {
        const x0 = Math.max(wallInset, cx - topSize / 2);
        const y0 = Math.max(wallInset, cy - topSize / 2);
        const x1 = Math.min(stack.widthMm - wallInset, cx + topSize / 2);
        const y1 = Math.min(stack.depthMm - wallInset, cy + topSize / 2);
        const topW = x1 - x0;
        const topD = y1 - y0;
        if (topW < 6 || topD < 6) {
          continue;
        }
        const insetX = Math.min(chamfer, Math.max(0, (topW - 6) / 2));
        const insetY = Math.min(chamfer, Math.max(0, (topD - 6) / 2));
        topRing = clippedScoopOutline(x0, y0, topW, topD, topR, ribZ, segments);
        bottomRing = clippedScoopOutline(
          x0 + insetX,
          y0 + insetY,
          topW - 2 * insetX,
          topD - 2 * insetY,
          Math.max(0.4, bottomR),
          scoopZ,
          segments,
        );
      }
      specs.push({
        topPoints: topRing.map((p) => ({ x: p.x, y: p.y })),
        bottomPoints: bottomRing.map((p) => ({ x: p.x, y: p.y })),
        topRing,
        bottomRing,
        ribZ,
        scoopZ,
      });
    }
  }
  return specs;
}

/** @deprecated Prefer lightweightScoopSpecs for chamfered rib scoops. */
export function lightweightTopScoopPockets(
  params: InsertMeshParams,
  stack: BinFloorStack,
): PocketRegion[] {
  return lightweightScoopSpecs(params, stack).map((scoop) => ({
    points: scoop.bottomPoints,
    depthMm: Math.max(0.4, stack.cavityTopZ - scoop.scoopZ),
    role: "pocket" as const,
  }));
}

/**
 * Open-bin pockets: one cavity, or a compartment grid with interior walls.
 * Lightweight scoops are applied separately (chamfered) so tool cutouts keep
 * the solid-insert path and existing Cutout behavior is preserved.
 */
export function pocketsWithOpenBinCavity(
  params: InsertMeshParams,
): PocketRegion[] {
  const existing = params.pockets.filter((p) => p.points.length >= 3);
  if (existing.length > 0) {
    return existing;
  }
  const stack = binFloorStack(params);
  const lipSides = params.lipSides ?? ALL_LIP_SIDES;
  const corners = hasAllLipSides(lipSides)
    ? undefined
    : cornerRadiiForLipSides(lipSides, stack.radius);
  return openBinMainPockets(stack, corners);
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
