import type { BinFrontSide, BinStyle, Vec2 } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  cellCenterMm,
  clampCompartmentCount,
  clampFingerScoopRadiusMm,
  clampInteriorWallThicknessMm,
  clampWallThicknessMm,
  footprintMm,
  heightMm,
  oppositeBinFrontSide,
  defaultBinLabelSide,
  printedLabelSlotFromLedge,
} from "@gridfinity-studio/gridfinity";
import {
  rectRingWithCornerRadii,
  roundedRectRing,
} from "../baseplate/meshBuilder.js";
import {
  binCavityRing,
  binHasCell,
  binIsFullRectangle,
} from "./binOutline.js";
import { intersectRings } from "./polygonBoolean.js";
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
  params: InsertMeshParams,
  stack: BinFloorStack,
  corners: CornerRadiiMm | undefined,
): PocketRegion[] {
  const depthMm = Math.max(0.4, stack.cavityTopZ - stack.floorMin);
  if (stack.compartmentsX <= 1 && stack.compartmentsY <= 1) {
    const irregular = binCavityRing(
      params,
      stack.widthMm,
      stack.depthMm,
      stack.radius,
      stack.wallThicknessMm,
    );
    return [
      {
        points:
          irregular.length >= 3
            ? irregular
            : openBinCavityRing(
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
  const cavity = binIsFullRectangle(params)
    ? openBinCavityRing(
        stack.widthMm,
        stack.depthMm,
        stack.radius,
        stack.wallThicknessMm,
        corners,
      )
    : binCavityRing(
        params,
        stack.widthMm,
        stack.depthMm,
        stack.radius,
        stack.wallThicknessMm,
      );
  for (let col = 0; col < stack.compartmentsX; col += 1) {
    for (let row = 0; row < stack.compartmentsY; row += 1) {
      const x0 = outerWall + col * (cellW + innerWall);
      const y0 = outerWall + row * (cellD + innerWall);
      const rect = compartmentRect(x0, y0, cellW, cellD, cornerR);
      const clipped = binIsFullRectangle(params)
        ? [rect]
        : intersectRings(rect, cavity);
      for (const points of clipped) {
        if (points.length < 3) {
          continue;
        }
        pockets.push({
          points,
          depthMm,
          role: "pocket",
        });
      }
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
      if (!binHasCell(params, col, row)) {
        continue;
      }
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

/**
 * Open-bin pockets: one cavity, or a compartment grid with interior walls.
 * Lightweight scoops are applied separately (chamfered) so tool cutouts keep
 * the solid-insert path and existing Cutout behavior is preserved.
 */
export function pocketsWithOpenBinCavity(
  params: InsertMeshParams,
): PocketRegion[] {
  const existing = params.pockets.filter((p) => p.points.length >= 3);
  // Mesh cutouts must never invent an open tray — but keep explicit pockets
  // (e.g. STL silhouette prisms from Orient/Layout).
  if (
    params.binStyle === "filled" ||
    params.suppressOpenBinCavity === true ||
    (params.meshCutters?.length ?? 0) > 0
  ) {
    return existing;
  }
  if (existing.length > 0) {
    return existing;
  }
  const stack = binFloorStack(params);
  const lipSides = params.lipSides ?? ALL_LIP_SIDES;
  const corners = hasAllLipSides(lipSides)
    ? undefined
    : cornerRadiiForLipSides(lipSides, stack.radius);
  return openBinMainPockets(params, stack, corners);
}

export type LabelLedgeSpec = {
  side: BinFrontSide;
  style: "tape12" | "printed";
  /** Start of the ledge along the wall axis (mm). */
  along0: number;
  /** End of the ledge along the wall axis (mm). */
  along1: number;
  /** Wall face coordinate (inner cavity face). */
  wallPos: number;
  /** Tip of the ledge into the cavity. */
  tipPos: number;
  zTop: number;
  zFlatBottom: number;
  /** Bottom of the 45° underside at the wall. */
  zWedgeBottom: number;
  /**
   * Optional top-face pocket for a swappable 3D-printed plate.
   * Coordinates match the ledge's along / depth axes.
   */
  plateSlot?: {
    along0: number;
    along1: number;
    wallPos: number;
    tipPos: number;
    zBottom: number;
    /** Plan-view corner radius shared with matching label plates (mm). */
    cornerRadiusMm: number;
  };
};

export type CompartmentBounds = {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
};

/** Axis-aligned open-compartment rectangles for divider grids. */
export function compartmentBounds(stack: BinFloorStack): CompartmentBounds[] {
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
  if (stack.compartmentsX <= 1 && stack.compartmentsY <= 1) {
    return [
      {
        x0: outerWall,
        y0: outerWall,
        x1: stack.widthMm - outerWall,
        y1: stack.depthMm - outerWall,
      },
    ];
  }
  const cellW =
    (innerW - (stack.compartmentsX - 1) * innerWall) / stack.compartmentsX;
  const cellD =
    (innerD - (stack.compartmentsY - 1) * innerWall) / stack.compartmentsY;
  if (cellW < 4 || cellD < 4) {
    return [
      {
        x0: outerWall,
        y0: outerWall,
        x1: stack.widthMm - outerWall,
        y1: stack.depthMm - outerWall,
      },
    ];
  }
  const cells: CompartmentBounds[] = [];
  for (let col = 0; col < stack.compartmentsX; col += 1) {
    for (let row = 0; row < stack.compartmentsY; row += 1) {
      const x0 = outerWall + col * (cellW + innerWall);
      const y0 = outerWall + row * (cellD + innerWall);
      cells.push({
        x0,
        y0,
        x1: x0 + cellW,
        y1: y0 + cellD,
      });
    }
  }
  return cells;
}

function labelStyleDepthMm(style: "tape12" | "printed"): number {
  return style === "printed"
    ? GRIDFINITY.labelPrintedDepthMm
    : GRIDFINITY.labelTape12DepthMm;
}

type WallSpan = {
  along0: number;
  along1: number;
  wallPos: number;
};

function cavityRingForParams(
  params: InsertMeshParams,
  stack: BinFloorStack,
): Vec2[] {
  if (binIsFullRectangle(params)) {
    return openBinCavityRing(
      stack.widthMm,
      stack.depthMm,
      stack.radius,
      stack.wallThicknessMm,
    );
  }
  return binCavityRing(
    params,
    stack.widthMm,
    stack.depthMm,
    stack.radius,
    stack.wallThicknessMm,
  );
}

/** Axis-aligned cavity edges that face `side`, merged into continuous spans. */
function cavitySideSpans(ring: Vec2[], side: BinFrontSide): WallSpan[] {
  const spans: WallSpan[] = [];
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (side === "south" && Math.abs(dy) < 0.4 && dx > 1) {
      spans.push({
        along0: Math.min(a.x, b.x),
        along1: Math.max(a.x, b.x),
        wallPos: (a.y + b.y) / 2,
      });
    } else if (side === "north" && Math.abs(dy) < 0.4 && dx < -1) {
      spans.push({
        along0: Math.min(a.x, b.x),
        along1: Math.max(a.x, b.x),
        wallPos: (a.y + b.y) / 2,
      });
    } else if (side === "west" && Math.abs(dx) < 0.4 && dy < -1) {
      spans.push({
        along0: Math.min(a.y, b.y),
        along1: Math.max(a.y, b.y),
        wallPos: (a.x + b.x) / 2,
      });
    } else if (side === "east" && Math.abs(dx) < 0.4 && dy > 1) {
      spans.push({
        along0: Math.min(a.y, b.y),
        along1: Math.max(a.y, b.y),
        wallPos: (a.x + b.x) / 2,
      });
    }
  }
  spans.sort((a, b) => a.wallPos - b.wallPos || a.along0 - b.along0);
  const merged: WallSpan[] = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (
      last &&
      Math.abs(last.wallPos - span.wallPos) < 0.6 &&
      span.along0 <= last.along1 + 0.6
    ) {
      last.along0 = Math.min(last.along0, span.along0);
      last.along1 = Math.max(last.along1, span.along1);
      continue;
    }
    merged.push({ ...span });
  }
  return merged.filter((span) => span.along1 - span.along0 >= 4);
}

/**
 * Interior label ledges: one tab per compartment on `frontSide`.
 * Default along-wall length spans the full side; `labelLengthMm` > 0 centers a
 * custom length. `tape12` depth fits 12 mm tape; `printed` adds a plate slot.
 */
export function labelLedgeSpecs(
  params: InsertMeshParams,
  stack: BinFloorStack,
): LabelLedgeSpec[] {
  if (params.binStyle === "filled" || params.labelSlot !== true || !params.tray) {
    return [];
  }
  const side =
    params.frontSide ??
    defaultBinLabelSide(
      params.unitsX,
      params.unitsY,
      params.compartmentsX ?? 1,
      params.compartmentsY ?? 1,
    );
  const style = params.labelStyle === "printed" ? "printed" : "tape12";
  const depthMm = labelStyleDepthMm(style);
  const zTop = stack.cavityTopZ;
  const thickness = GRIDFINITY.labelLedgeThicknessMm;
  const customLength =
    typeof params.labelLengthMm === "number" && params.labelLengthMm > 0
      ? params.labelLengthMm
      : 0;
  const specs: LabelLedgeSpec[] = [];

  if (!binIsFullRectangle(params)) {
    const depth = Math.min(depthMm, 12);
    for (const span of cavitySideSpans(cavityRingForParams(params, stack), side)) {
      const alongSpan = span.along1 - span.along0;
      const along =
        customLength > 0
          ? Math.min(Math.max(GRIDFINITY.labelLengthMinMm, customLength), alongSpan)
          : alongSpan;
      if (along < 4) {
        continue;
      }
      const mid = (span.along0 + span.along1) / 2;
      const along0 = customLength > 0 ? mid - along / 2 : span.along0;
      const along1 = customLength > 0 ? mid + along / 2 : span.along1;
      const wallPos = span.wallPos;
      const tipPos =
        side === "south" || side === "west" ? wallPos + depth : wallPos - depth;
      const zFlatBottom = zTop - thickness;
      const ledge: LabelLedgeSpec = {
        side,
        style,
        along0,
        along1,
        wallPos,
        tipPos,
        zTop,
        zFlatBottom,
        zWedgeBottom: zFlatBottom - depth,
      };
      specs.push(ledge);
    }
    return specs;
  }

  for (const cell of compartmentBounds(stack)) {
    const spanX = cell.x1 - cell.x0;
    const spanY = cell.y1 - cell.y0;
    const alongSpan = side === "east" || side === "west" ? spanY : spanX;
    const depthSpan = side === "east" || side === "west" ? spanX : spanY;
    const along =
      customLength > 0
        ? Math.min(
            Math.max(GRIDFINITY.labelLengthMinMm, customLength),
            alongSpan,
          )
        : alongSpan;
    const depth = Math.min(depthMm, Math.max(2, depthSpan * 0.45));
    if (along < 4 || depth < 2) {
      continue;
    }

    const zFlatBottom = zTop - thickness;
    const zWedgeBottom = zFlatBottom - depth;
    let along0: number;
    let along1: number;
    if (side === "east" || side === "west") {
      const midAlong = (cell.y0 + cell.y1) / 2;
      along0 = customLength > 0 ? midAlong - along / 2 : cell.y0;
      along1 = customLength > 0 ? midAlong + along / 2 : cell.y1;
    } else {
      const midAlong = (cell.x0 + cell.x1) / 2;
      along0 = customLength > 0 ? midAlong - along / 2 : cell.x0;
      along1 = customLength > 0 ? midAlong + along / 2 : cell.x1;
    }

    let wallPos: number;
    let tipPos: number;
    if (side === "south") {
      wallPos = cell.y0;
      tipPos = cell.y0 + depth;
    } else if (side === "north") {
      wallPos = cell.y1;
      tipPos = cell.y1 - depth;
    } else if (side === "west") {
      wallPos = cell.x0;
      tipPos = cell.x0 + depth;
    } else {
      wallPos = cell.x1;
      tipPos = cell.x1 - depth;
    }

    const ledge: LabelLedgeSpec = {
      side,
      style,
      along0,
      along1,
      wallPos,
      tipPos,
      zTop,
      zFlatBottom,
      zWedgeBottom,
    };

    if (style === "printed") {
      const slotClear = GRIDFINITY.labelPrintedSlotClearanceMm;
      const alongInset = GRIDFINITY.labelPrintedSlotAlongInsetMm;
      const depthInset = GRIDFINITY.labelPrintedSlotDepthInsetMm;
      const slotAlong0 = along0 + alongInset;
      const slotAlong1 = along1 - alongInset;
      const towardTip = tipPos > wallPos ? 1 : -1;
      const slotWall = wallPos + towardTip * depthInset;
      const slotTip = tipPos - towardTip * depthInset;
      const slot = printedLabelSlotFromLedge(along1 - along0, depth);
      if (slot.alongMm > 4 && slot.depthMm > 3) {
        ledge.plateSlot = {
          along0: slotAlong0,
          along1: slotAlong1,
          wallPos: slotWall,
          tipPos: slotTip,
          zBottom: zTop - thickness - slotClear,
          cornerRadiusMm: slot.cornerRadiusMm,
        };
      }
    }

    specs.push(ledge);
  }
  return specs;
}

export type FingerScoopSpec = {
  side: BinFrontSide;
  /** Start of the scoop along the wall axis (mm). */
  along0: number;
  /** End of the scoop along the wall axis (mm). */
  along1: number;
  /** Inner wall face coordinate. */
  wallPos: number;
  /** +1 when the cavity is in the +axis direction from the wall. */
  intoSign: 1 | -1;
  floorZ: number;
  radiusMm: number;
};

/**
 * Floor–wall finger scoops: one fillet per compartment on `fingerScoopSide`
 * (default: opposite of the label / front side). Always spans the full wall.
 */
export function fingerScoopSpecs(
  params: InsertMeshParams,
  stack: BinFloorStack,
): FingerScoopSpec[] {
  if (
    params.binStyle === "filled" ||
    params.fingerScoop !== true ||
    !params.tray
  ) {
    return [];
  }
  const front =
    params.frontSide ??
    defaultBinLabelSide(
      params.unitsX,
      params.unitsY,
      params.compartmentsX ?? 1,
      params.compartmentsY ?? 1,
    );
  const side = params.fingerScoopSide ?? oppositeBinFrontSide(front);
  const floorZ =
    stack.binStyle === "lightweight" ? stack.scoopFloorZ : stack.floorMin;
  const cavityHeight = Math.max(1, stack.cavityTopZ - floorZ);
  const requestedR = clampFingerScoopRadiusMm(
    params.fingerScoopRadiusMm ?? GRIDFINITY.fingerScoopRadiusMm,
  );
  const specs: FingerScoopSpec[] = [];

  if (!binIsFullRectangle(params)) {
    for (const span of cavitySideSpans(cavityRingForParams(params, stack), side)) {
      const alongSpan = span.along1 - span.along0;
      const maxR = Math.min(requestedR, cavityHeight * 0.55, alongSpan * 0.45);
      if (maxR < GRIDFINITY.fingerScoopRadiusMinMm - 1e-6) {
        continue;
      }
      specs.push({
        side,
        along0: span.along0,
        along1: span.along1,
        wallPos: span.wallPos,
        intoSign: side === "south" || side === "west" ? 1 : -1,
        floorZ,
        radiusMm: Math.max(GRIDFINITY.fingerScoopRadiusMinMm, maxR),
      });
    }
    return specs;
  }

  for (const cell of compartmentBounds(stack)) {
    const spanX = cell.x1 - cell.x0;
    const spanY = cell.y1 - cell.y0;
    const alongSpan = side === "east" || side === "west" ? spanY : spanX;
    const intoSpan = side === "east" || side === "west" ? spanX : spanY;
    if (alongSpan < 4) {
      continue;
    }
    const maxR = Math.min(
      requestedR,
      intoSpan * 0.45,
      cavityHeight * 0.55,
    );
    if (maxR < GRIDFINITY.fingerScoopRadiusMinMm - 1e-6) {
      continue;
    }
    const radiusMm = Math.max(GRIDFINITY.fingerScoopRadiusMinMm, maxR);

    let along0: number;
    let along1: number;
    let wallPos: number;
    let intoSign: 1 | -1;
    if (side === "south") {
      along0 = cell.x0;
      along1 = cell.x1;
      wallPos = cell.y0;
      intoSign = 1;
    } else if (side === "north") {
      along0 = cell.x0;
      along1 = cell.x1;
      wallPos = cell.y1;
      intoSign = -1;
    } else if (side === "west") {
      along0 = cell.y0;
      along1 = cell.y1;
      wallPos = cell.x0;
      intoSign = 1;
    } else {
      along0 = cell.y0;
      along1 = cell.y1;
      wallPos = cell.x1;
      intoSign = -1;
    }

    specs.push({
      side,
      along0,
      along1,
      wallPos,
      intoSign,
      floorZ,
      radiusMm,
    });
  }
  return specs;
}
