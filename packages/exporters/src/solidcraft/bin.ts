import {
  applyTransform2D,
  type BinFrontSide,
  type StudioDocument,
} from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  TOP_TEXT_EXTRUDE_MM,
  TOP_TEXT_FUSE_OVERLAP_MM,
  TOP_TEXT_SIZE_DEFAULT_MM,
  binOccupancyOutline,
  cellCenterMm,
  clampTopTextSizeMm,
  hasTopTextContent,
  isCellOccupied,
  isFullRectangleOccupancy,
  isTopText,
  magnetCentersInCell,
  normalizeOccupancy,
  offsetClosedRing,
  sanitizeTopTextContent,
  topTextGlyphContours,
} from "@gridfinity-studio/gridfinity";
import { intersectRings } from "@gridfinity-studio/geometry";
import binTemplate from "../templates/bin.json" with { type: "json" };
import {
  cloneDocument,
  countExpr,
  lengthExpr,
  SolidCraftBuilder,
} from "./document.js";
import { appendPocketCuts, cutoutPockets } from "./pockets.js";
import {
  closedRingSketch,
  originPlane,
  polygonSketch,
  roundedRectSketch,
  sampledRoundedRect,
  sampledRoundedRectSketch,
  scoopProfileSketch,
  xyPlane,
} from "./sketches.js";
import type { SolidCraftDocument, Vec2 } from "./types.js";
import {
  placementFor,
  type BinConfig,
  type BinShell,
} from "./translate.js";
import { appendMeshCavities } from "./meshCavity.js";
import type { SolidCraftWriteOptions } from "./types.js";

function compartmentRects(config: BinConfig): Array<{
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}> {
  const wall = config.wallThicknessMm;
  const innerWall = config.interiorWallThicknessMm;
  const innerW = Math.max(
    GRIDFINITY.interiorClearanceMinMm,
    config.widthMm - 2 * wall,
  );
  const innerD = Math.max(
    GRIDFINITY.interiorClearanceMinMm,
    config.depthMm - 2 * wall,
  );
  if (config.compartmentsX <= 1 && config.compartmentsY <= 1) {
    return [{ x0: wall, y0: wall, x1: config.widthMm - wall, y1: config.depthMm - wall }];
  }
  const cellW =
    (innerW - (config.compartmentsX - 1) * innerWall) / config.compartmentsX;
  const cellD =
    (innerD - (config.compartmentsY - 1) * innerWall) / config.compartmentsY;
  if (cellW < 4 || cellD < 4) {
    return [{ x0: wall, y0: wall, x1: config.widthMm - wall, y1: config.depthMm - wall }];
  }
  const cells = [];
  for (let col = 0; col < config.compartmentsX; col += 1) {
    for (let row = 0; row < config.compartmentsY; row += 1) {
      const x0 = wall + col * (cellW + innerWall);
      const y0 = wall + row * (cellD + innerWall);
      cells.push({ x0, y0, x1: x0 + cellW, y1: y0 + cellD });
    }
  }
  return cells;
}

function cavityRingExprs(config: BinConfig): {
  points: Array<{ x: number; y: number }>;
  exprs: Array<{ x: string; y: string }>;
} {
  const wall = config.wallThicknessMm;
  const innerW = Math.max(
    GRIDFINITY.interiorClearanceMinMm,
    config.widthMm - 2 * wall,
  );
  const innerD = Math.max(
    GRIDFINITY.interiorClearanceMinMm,
    config.depthMm - 2 * wall,
  );
  const radius = Math.max(
    0.4,
    Math.min(
      GRIDFINITY.socketCornerRadiusMm - wall,
      innerW / 4,
      innerD / 4,
    ),
  );
  const points = sampledRoundedRect({
    cx: config.widthMm / 2,
    cy: config.depthMm / 2,
    width: innerW,
    depth: innerD,
    radius,
  });
  const exprs = points.map((point) => {
    const dx = point.x - config.widthMm / 2;
    const dy = point.y - config.depthMm / 2;
    return {
      x: `Width / 2 + (${dx}) * ((Width - 2 * Wall) / ${innerW})`,
      y: `Depth / 2 + (${dy}) * ((Depth - 2 * Wall) / ${innerD})`,
    };
  });
  return { points, exprs };
}

function lipBaseExpr(config: BinConfig): string {
  return config.lipRaiseMm > 0
    ? `Height - LipH + ${config.lipRaiseMm} mm`
    : "Height - LipH";
}

function binProfile(config: BinConfig) {
  return {
    gridSizeMm: config.gridSizeMm,
    heightUnitMm: config.heightUnitMm,
    magnetDiameterMm: config.magnetDiameterMm,
    magnetDepthMm: config.magnetDepthMm,
  };
}

function binIsIrregular(config: BinConfig): boolean {
  return !isFullRectangleOccupancy(
    config.unitsX,
    config.unitsY,
    config.occupiedCells,
  );
}

function binOuterRing(config: BinConfig): Vec2[] {
  return binOccupancyOutline(
    config.unitsX,
    config.unitsY,
    config.occupiedCells,
    binProfile(config),
  );
}

function binCavityRing(config: BinConfig): Vec2[] {
  return offsetClosedRing(binOuterRing(config), config.wallThicknessMm);
}

type WallSpan = { along0: number; along1: number; wallPos: number };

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

function compartmentClipRings(
  config: BinConfig,
  cell: { x0: number; y0: number; x1: number; y1: number },
): Vec2[][] {
  const rect = [
    { x: cell.x0, y: cell.y0 },
    { x: cell.x1, y: cell.y0 },
    { x: cell.x1, y: cell.y1 },
    { x: cell.x0, y: cell.y1 },
  ];
  if (!binIsIrregular(config)) {
    return [rect];
  }
  return intersectRings(rect, binCavityRing(config)).filter(
    (ring) => ring.length >= 3,
  );
}

function addStackingLip(
  builder: SolidCraftBuilder,
  config: BinConfig,
  trayClosed: boolean,
): void {
  builder.setSuppressed("StackingLip", true);
  for (const name of ["LipA", "LipB", "LipC", "LipD"]) {
    builder.setSuppressed(name, true);
  }
  if (config.lipDesign === "none") {
    return;
  }
  const radius = Math.min(
    GRIDFINITY.socketCornerRadiusMm,
    config.widthMm / 2,
    config.depthMm / 2,
  );
  const irregular = binIsIrregular(config);
  const outerRing = irregular ? binOuterRing(config) : null;
  const outerSketch = (ring: Vec2[] | null) =>
    ring
      ? closedRingSketch(ring)
      : roundedRectSketch({
          x0: 0,
          y0: 0,
          x1: config.widthMm,
          y1: config.depthMm,
          radius,
          x1Expr: "Width",
          y1Expr: "Depth",
          radiusParam: "CornerR",
        });
  const outerA = builder.addFeature({
    name: "LipOuterA",
    type: "sketch",
    plane: xyPlane(`${lipBaseExpr(config)} - 0.1 mm`),
    sketch: outerSketch(outerRing),
  });
  const outerB = builder.addFeature({
    name: "LipOuterB",
    type: "sketch",
    plane: xyPlane(`Height + ${config.lipRaiseMm} mm`),
    sketch: outerSketch(outerRing),
  });
  builder.addFeature({
    name: "LipOuter",
    type: "loft",
    sections: [
      { sketch: outerA, profiles: { type: "all" } },
      { sketch: outerB, profiles: { type: "all" } },
    ],
    operation: "join",
  });
  const inner = (
    name: string,
    plane: string,
    insetExpr: string,
    insetMm: number,
    radiusExpr: string,
    radiusMm: number,
  ) =>
    builder.addFeature({
      name,
      type: "sketch",
      plane: xyPlane(plane),
      sketch: outerRing
        ? closedRingSketch(offsetClosedRing(outerRing, insetMm))
        : roundedRectSketch({
            x0: insetMm,
            y0: insetMm,
            x1: config.widthMm - insetMm,
            y1: config.depthMm - insetMm,
            radius: radiusMm,
            x0Expr: insetExpr,
            y0Expr: insetExpr,
            x1Expr: `Width - (${insetExpr})`,
            y1Expr: `Depth - (${insetExpr})`,
            radiusParam: radiusExpr,
          }),
    });
  const filledInsetExpr =
    "LipSmall + LipBig - LipSmall * 0.1 mm / (LipSmall + 0.1 mm)";
  const lipOverlap = config.lipRaiseMm > 0;
  const closedInset = trayClosed && !lipOverlap;
  if (closedInset) {
    builder.addParam("LipBaseInset", filledInsetExpr, "mm");
    builder.addParam("LipBottomR", "CornerR - LipBaseInset", "mm");
  } else {
    builder.addParam("LipBottomR", "CornerR - LipSmall - LipBig", "mm");
  }
  builder.addParam("LipMidR", "CornerR - LipBig", "mm");
  builder.addParam("LipTopR", "CornerR - LipTip", "mm");
  const filledInsetMm =
    GRIDFINITY.stackingLipSmallTaperMm +
    GRIDFINITY.stackingLipBigTaperMm -
    (GRIDFINITY.stackingLipSmallTaperMm * GRIDFINITY.stackingLipOverlapMm) /
      (GRIDFINITY.stackingLipSmallTaperMm + GRIDFINITY.stackingLipOverlapMm);
  const innerA = inner(
    "LipInnerA",
    lipOverlap ? `${lipBaseExpr(config)} - 0.1 mm` : lipBaseExpr(config),
    closedInset ? "LipBaseInset" : "LipSmall + LipBig",
    closedInset
      ? filledInsetMm
      : GRIDFINITY.stackingLipSmallTaperMm + GRIDFINITY.stackingLipBigTaperMm,
    "LipBottomR",
    Math.max(
      0.4,
      radius -
        (closedInset
          ? filledInsetMm
          : GRIDFINITY.stackingLipSmallTaperMm +
            GRIDFINITY.stackingLipBigTaperMm),
    ),
  );
  const innerB = inner(
    "LipInnerB",
    `${lipBaseExpr(config)} + LipSmall`,
    "LipBig",
    GRIDFINITY.stackingLipBigTaperMm,
    "LipMidR",
    Math.max(0.4, radius - GRIDFINITY.stackingLipBigTaperMm),
  );
  const innerC = inner(
    "LipInnerC",
    `${lipBaseExpr(config)} + LipSmall + LipVert`,
    "LipBig",
    GRIDFINITY.stackingLipBigTaperMm,
    "LipMidR",
    Math.max(0.4, radius - GRIDFINITY.stackingLipBigTaperMm),
  );
  const innerD = inner(
    "LipInnerD",
    `Height + ${config.lipRaiseMm} mm`,
    "LipTip",
    0.05,
    "LipTopR",
    Math.max(0.4, radius - 0.05),
  );
  builder.addFeature({
    name: "LipLower",
    type: "loft",
    sections: [
      { sketch: innerA, profiles: { type: "all" } },
      { sketch: innerB, profiles: { type: "all" } },
    ],
    operation: "cut",
  });
  builder.addFeature({
    name: "LipWall",
    type: "extrude",
    sketch: innerB,
    profiles: { type: "all" },
    extent: {
      distance: "LipVert",
      convention: "total_distance",
      direction: "positive",
    },
    operation: "cut",
  });
  builder.addFeature({
    name: "LipUpper",
    type: "loft",
    sections: [
      { sketch: innerC, profiles: { type: "all" } },
      { sketch: innerD, profiles: { type: "all" } },
    ],
    operation: "cut",
  });
}

function addLiteScoops(builder: SolidCraftBuilder, config: BinConfig): void {
  if (config.binStyle !== "lightweight") {
    return;
  }
  const relief = config.floorMinMm - config.scoopFloorMm;
  if (relief < 0.6) {
    return;
  }
  const rib = Math.max(config.wallThicknessMm, GRIDFINITY.wallThicknessMinMm);
  const topSize = Math.max(8, config.gridSizeMm - GRIDFINITY.binClearanceMm - 2 * rib);
  const chamfer = Math.min(
    GRIDFINITY.binLiteRibChamferMm,
    relief * 0.85,
    Math.max(0.4, (topSize - 8) / 2),
  );
  const bottomSize = Math.max(6, topSize - 2 * chamfer);
  const topR = Math.max(0.5, GRIDFINITY.socketCornerRadiusMm - rib);
  const bottomR = Math.max(0.4, topR - chamfer * 0.5);
  builder.addParam("LiteRelief", lengthExpr(relief), "mm");
  builder.addParam("LiteTop", lengthExpr(topSize), "mm");
  builder.addParam("LiteBottom", lengthExpr(bottomSize), "mm");
  builder.addParam("LiteTopR", lengthExpr(topR), "mm");
  builder.addParam("LiteBottomR", lengthExpr(bottomR), "mm");
  let index = 0;
  const occupied = normalizeOccupancy(
    config.unitsX,
    config.unitsY,
    config.occupiedCells,
  );
  for (let col = 0; col < config.unitsX; col += 1) {
    for (let row = 0; row < config.unitsY; row += 1) {
      if (!isCellOccupied(occupied, col, row)) {
        continue;
      }
      const c = cellCenterMm(col, row, {
        gridSizeMm: config.gridSizeMm,
        heightUnitMm: config.heightUnitMm,
        magnetDiameterMm: config.magnetDiameterMm,
        magnetDepthMm: config.magnetDepthMm,
      });
      const cx = c.x - GRIDFINITY.binClearanceMm / 2;
      const cy = c.y - GRIDFINITY.binClearanceMm / 2;
      index += 1;
      const topSketch = sampledRoundedRectSketch({
        cx,
        cy,
        width: topSize,
        depth: topSize,
        radius: topR,
      });
      const botSketch = sampledRoundedRectSketch({
        cx,
        cy,
        width: bottomSize,
        depth: bottomSize,
        radius: bottomR,
      });
      const topId = builder.addFeature({
        name: `LiteScoop${index}Top`,
        type: "sketch",
        plane: xyPlane(lengthExpr(config.floorMinMm + 0.25)),
        sketch: topSketch,
      });
      const botId = builder.addFeature({
        name: `LiteScoop${index}Bottom`,
        type: "sketch",
        plane: xyPlane(lengthExpr(config.scoopFloorMm)),
        sketch: botSketch,
      });
      builder.addFeature({
        name: `LiteScoop${index}`,
        type: "loft",
        sections: [
          { sketch: topId, profiles: { type: "all" } },
          { sketch: botId, profiles: { type: "all" } },
        ],
        operation: "cut",
      });
    }
  }
}

function addRimRaiseCollar(builder: SolidCraftBuilder, config: BinConfig): void {
  if (config.lipRaiseMm <= 0 || config.lipDesign === "none") {
    return;
  }
  builder.addParam("CollarInset", "max(0.6 mm, Wall)", "mm");
  builder.addParam("CollarR", "max(0.1 mm, CornerR - CollarInset)", "mm");
  const inset = Math.max(0.6, config.wallThicknessMm);
  const radius = Math.max(
    0.1,
    Math.min(
      GRIDFINITY.socketCornerRadiusMm,
      config.widthMm / 2,
      config.depthMm / 2,
    ) - inset,
  );
  const sketchId = builder.addFeature({
    name: "RimRaiseSketch",
    type: "sketch",
    plane: xyPlane("Height - Lip * LipH + LipRaise - 0.1 mm"),
    sketch: binIsIrregular(config)
      ? closedRingSketch(offsetClosedRing(binOuterRing(config), inset))
      : roundedRectSketch({
          x0: inset,
          y0: inset,
          x1: config.widthMm - inset,
          y1: config.depthMm - inset,
          radius,
          x0Expr: "CollarInset",
          y0Expr: "CollarInset",
          x1Expr: "Width - CollarInset",
          y1Expr: "Depth - CollarInset",
          radiusParam: "CollarR",
        }),
  });
  builder.addFeature({
    name: "RimRaise",
    type: "extrude",
    sketch: sketchId,
    profiles: { type: "all" },
    extent: {
      distance: "LipRaise - 0.1 mm",
      convention: "total_distance",
      direction: "negative",
    },
    operation: "cut",
  });
}

function addDividerPockets(builder: SolidCraftBuilder, config: BinConfig): void {
  if (config.compartmentsX <= 1 && config.compartmentsY <= 1) {
    return;
  }
  builder.setSuppressed("Cavity", true);
  const radius = Math.max(0.4, GRIDFINITY.socketCornerRadiusMm - config.wallThicknessMm);
  builder.addParam("DividerR", lengthExpr(radius), "mm");
  let pocketIndex = 0;
  compartmentRects(config).forEach((cell) => {
    const rings = binIsIrregular(config)
      ? compartmentClipRings(config, cell)
      : [null];
    for (const ring of rings) {
      pocketIndex += 1;
      const n = pocketIndex;
      const sketchId = builder.addFeature({
        name: `DividerPocket${n}Sketch`,
        type: "sketch",
        plane: xyPlane("Height - Lip * LipH + 1 mm"),
        sketch: ring
          ? polygonSketch(ring)
          : sampledRoundedRectSketch({
              cx: (cell.x0 + cell.x1) / 2,
              cy: (cell.y0 + cell.y1) / 2,
              width: cell.x1 - cell.x0,
              depth: cell.y1 - cell.y0,
              radius,
            }),
      });
      builder.addFeature({
        name: `DividerPocket${n}`,
        type: "extrude",
        sketch: sketchId,
        profiles: { type: "all" },
        extent: {
          distance: "Height - Lip * LipH + 1 mm - FloorZ",
          convention: "total_distance",
          direction: "negative",
        },
        operation: "cut",
      });
    }
  });
}

function addLabelLedges(builder: SolidCraftBuilder, config: BinConfig): void {
  if (!config.labelSlot || config.binStyle === "filled") {
    return;
  }
  const depth =
    config.labelStyle === "printed"
      ? GRIDFINITY.labelPrintedDepthMm
      : GRIDFINITY.labelTape12DepthMm;
  const thickness = GRIDFINITY.labelLedgeThicknessMm;
  builder.addParam("LabelDepth", lengthExpr(depth), "mm");
  builder.addParam("LabelThick", lengthExpr(thickness), "mm");
  const labelTargets = binIsIrregular(config)
    ? cavitySideSpans(binCavityRing(config), config.frontSide).map((span) => ({
        along0: span.along0,
        along1: span.along1,
        wallPos: span.wallPos,
      }))
    : compartmentRects(config).map((cell) => {
        const side = config.frontSide;
        return {
          along0: side === "east" || side === "west" ? cell.y0 : cell.x0,
          along1: side === "east" || side === "west" ? cell.y1 : cell.x1,
          wallPos:
            side === "south"
              ? cell.y0
              : side === "north"
                ? cell.y1
                : side === "west"
                  ? cell.x0
                  : cell.x1,
        };
      });
  labelTargets.forEach((cell, index) => {
    const n = index + 1;
    const side = config.frontSide;
    const along0 = cell.along0;
    const along1 = cell.along1;
    const custom =
      config.labelLengthMm > 0
        ? Math.min(config.labelLengthMm, along1 - along0)
        : along1 - along0;
    const mid = (along0 + along1) / 2;
    const a0 = config.labelLengthMm > 0 ? mid - custom / 2 : along0;
    const a1 = config.labelLengthMm > 0 ? mid + custom / 2 : along1;
    const zTop = config.cavityTopMm + config.lipRaiseMm;
    const zFlat = zTop - thickness;
    const zWedge = zFlat - depth;
    let sketch;
    let plane;
    let distance: string;
    let wall: number;
    let tip: number;
    if (side === "south" || side === "north") {
      wall = cell.wallPos;
      tip = side === "south" ? cell.wallPos + depth : cell.wallPos - depth;
      sketch = polygonSketch([
        { x: wall, y: zTop },
        { x: tip, y: zTop },
        { x: tip, y: zFlat },
        { x: wall, y: zWedge },
      ]);
      plane = originPlane("YZ");
      distance = lengthExpr(a0);
    } else {
      wall = cell.wallPos;
      tip = side === "west" ? cell.wallPos + depth : cell.wallPos - depth;
      sketch = polygonSketch([
        { x: wall, y: -zTop },
        { x: tip, y: -zTop },
        { x: tip, y: -zFlat },
        { x: wall, y: -zWedge },
      ]);
      plane = originPlane("XZ");
      distance = lengthExpr(a0);
    }
    const sketchId = builder.addFeature({
      name: `LabelLedge${n}Sketch`,
      type: "sketch",
      plane: {
        type: "offset",
        base: plane,
        distance,
      },
      sketch,
    });
    builder.addFeature({
      name: `LabelLedge${n}`,
      type: "extrude",
      sketch: sketchId,
      profiles: { type: "all" },
      extent: {
        distance: lengthExpr(Math.max(0.4, a1 - a0)),
        convention: "total_distance",
        direction: "positive",
      },
      operation: "join",
    });
    if (config.labelStyle === "printed") {
      const alongInset = GRIDFINITY.labelPrintedSlotAlongInsetMm;
      const depthInset = GRIDFINITY.labelPrintedSlotDepthInsetMm;
      const slotAlong0 = a0 + alongInset;
      const slotAlong1 = a1 - alongInset;
      const towardTip = tip > wall ? 1 : -1;
      const slotWall = wall + towardTip * depthInset;
      const slotTip = tip - towardTip * depthInset;
      const slotAlong = slotAlong1 - slotAlong0;
      const slotDepth = Math.abs(slotTip - slotWall);
      if (slotAlong > 4 && slotDepth > 3) {
        const slotR = Math.min(
          GRIDFINITY.labelPrintedSlotCornerRadiusMm,
          slotAlong / 2 - 0.05,
          slotDepth / 2 - 0.05,
        );
        const zBottom =
          zTop - thickness - GRIDFINITY.labelPrintedSlotClearanceMm;
        const slotSketch =
          side === "south" || side === "north"
            ? roundedRectSketch({
                x0: Math.min(slotAlong0, slotAlong1),
                y0: Math.min(slotWall, slotTip),
                x1: Math.max(slotAlong0, slotAlong1),
                y1: Math.max(slotWall, slotTip),
                radius: Math.max(0.2, slotR),
              })
            : roundedRectSketch({
                x0: Math.min(slotWall, slotTip),
                y0: Math.min(slotAlong0, slotAlong1),
                x1: Math.max(slotWall, slotTip),
                y1: Math.max(slotAlong0, slotAlong1),
                radius: Math.max(0.2, slotR),
              });
        const slotSketchId = builder.addFeature({
          name: `LabelSlot${n}Sketch`,
          type: "sketch",
          plane: xyPlane(lengthExpr(zBottom)),
          sketch: slotSketch,
        });
        builder.addFeature({
          name: `LabelSlot${n}`,
          type: "extrude",
          sketch: slotSketchId,
          profiles: { type: "all" },
          extent: {
            distance: lengthExpr(Math.max(0.4, zTop - zBottom + 0.2)),
            convention: "total_distance",
            direction: "positive",
          },
          operation: "cut",
        });
      }
    }
  });
}

function addTopText(
  builder: SolidCraftBuilder,
  document: StudioDocument,
  feature: BinShell,
  config: BinConfig,
  options: SolidCraftWriteOptions = {},
): void {
  const labels = document.tools.filter((tool) => isTopText(tool));
  if (labels.length === 0) {
    return;
  }
  let index = 0;
  for (const tool of labels) {
    const content = sanitizeTopTextContent(tool.topText?.content ?? tool.name);
    if (!hasTopTextContent(content)) {
      continue;
    }
    const sizeMm = clampTopTextSizeMm(
      tool.topText?.sizeMm ?? TOP_TEXT_SIZE_DEFAULT_MM,
    );
    const placement = placementFor(document, feature.id, tool);
    if (options.clipFootprintMm) {
      const { widthMm, depthMm } = options.clipFootprintMm;
      if (
        placement.translation.x < -1e-6 ||
        placement.translation.y < -1e-6 ||
        placement.translation.x > widthMm + 1e-6 ||
        placement.translation.y > depthMm + 1e-6
      ) {
        continue;
      }
    }
    const contours = topTextGlyphContours(content, sizeMm);
    for (const contour of contours) {
      if (contour.outer.length < 3) {
        continue;
      }
      index += 1;
      const outer = contour.outer.map((point) => applyTransform2D(point, placement));
      const holes = contour.holes
        .filter((hole) => hole.length >= 3)
        .map((hole) => hole.map((point) => applyTransform2D(point, placement)));
      const sketchId = builder.addFeature({
        name: `TopText${index}Sketch`,
        type: "sketch",
        plane: xyPlane(
          lengthExpr(config.cavityTopMm - TOP_TEXT_FUSE_OVERLAP_MM),
        ),
        sketch: polygonSketch(outer, undefined, holes),
      });
      builder.addFeature({
        name: `TopText${index}`,
        type: "extrude",
        sketch: sketchId,
        profiles: { type: "all" },
        extent: {
          distance: lengthExpr(TOP_TEXT_EXTRUDE_MM + TOP_TEXT_FUSE_OVERLAP_MM),
          convention: "total_distance",
          direction: "positive",
        },
        operation: "join",
      });
    }
  }
}

function addFingerScoops(builder: SolidCraftBuilder, config: BinConfig): void {
  if (!config.fingerScoop || config.binStyle === "filled") {
    return;
  }
  const floorZ =
    config.binStyle === "lightweight" ? config.scoopFloorMm : config.floorMinMm;
  builder.addParam("ScoopR", lengthExpr(config.fingerScoopRadiusMm), "mm");
  const scoopTargets = binIsIrregular(config)
    ? cavitySideSpans(binCavityRing(config), config.fingerScoopSide).map(
        (span) => ({
          along0: span.along0,
          along1: span.along1,
          wallPos: span.wallPos,
          intoSpan: Math.min(config.widthMm, config.depthMm),
        }),
      )
    : compartmentRects(config).map((cell) => {
        const side = config.fingerScoopSide;
        return {
          along0: side === "east" || side === "west" ? cell.y0 : cell.x0,
          along1: side === "east" || side === "west" ? cell.y1 : cell.x1,
          wallPos:
            side === "south"
              ? cell.y0
              : side === "north"
                ? cell.y1
                : side === "west"
                  ? cell.x0
                  : cell.x1,
          intoSpan:
            side === "east" || side === "west"
              ? cell.x1 - cell.x0
              : cell.y1 - cell.y0,
        };
      });
  scoopTargets.forEach((cell, index) => {
    const n = index + 1;
    const side = config.fingerScoopSide;
    const along0 = cell.along0;
    const along1 = cell.along1;
    const alongSpan = along1 - along0;
    const intoSpan = cell.intoSpan;
    if (alongSpan < 4) {
      return;
    }
    const maxR = Math.min(
      config.fingerScoopRadiusMm,
      intoSpan * 0.45,
      (config.cavityTopMm - floorZ) * 0.55,
    );
    if (maxR < GRIDFINITY.fingerScoopRadiusMinMm - 1e-6) {
      return;
    }
    const radius = Math.max(GRIDFINITY.fingerScoopRadiusMinMm, maxR);
    const wall = cell.wallPos;
    const into = side === "south" || side === "west" ? 1 : -1;
    const sketch = scoopProfileSketch({
      wall,
      floor: floorZ,
      into,
      radius,
      axis: side === "south" || side === "north" ? "yz" : "xz",
    });
    const plane =
      side === "south" || side === "north" ? originPlane("YZ") : originPlane("XZ");
    const sketchId = builder.addFeature({
      name: `FingerScoop${n}Sketch`,
      type: "sketch",
      plane: {
        type: "offset",
        base: plane,
        distance: lengthExpr(along0),
      },
      sketch,
    });
    builder.addFeature({
      name: `FingerScoop${n}`,
      type: "extrude",
      sketch: sketchId,
      profiles: { type: "all" },
      extent: {
        distance: lengthExpr(Math.max(0.4, along1 - along0)),
        convention: "total_distance",
        direction: "positive",
      },
      operation: "join",
    });
  });
}

export function buildBinDesign(
  document: StudioDocument,
  feature: BinShell,
  config: BinConfig,
  options: SolidCraftWriteOptions = {},
): { doc: SolidCraftDocument; blobs: SolidCraftBuilder["blobs"] } {
  const builder = new SolidCraftBuilder(
    cloneDocument(binTemplate as SolidCraftDocument),
  );
  builder.setName(config.title);
  builder.setParam("Grid", lengthExpr(config.gridSizeMm));
  builder.setParam("UnitsX", countExpr(config.unitsX));
  builder.setParam("UnitsY", countExpr(config.unitsY));
  builder.setParam("HeightUnits", countExpr(config.heightUnits));
  builder.setParam("HeightUnit", lengthExpr(config.heightUnitMm));
  builder.setParam("Wall", lengthExpr(config.wallThicknessMm));
  builder.addParam("PocketOffset", lengthExpr(config.pocketOffsetMm), "mm");
  builder.addParam("LipRaise", lengthExpr(config.lipRaiseMm), "mm");
  builder.addParam("MagnetFloor", lengthExpr(GRIDFINITY.magnetFloorMm), "mm");
  builder.addParam(
    "FloorZ",
    config.magnets
      ? "max(BaseH + PocketOffset, MagnetDepth + MagnetFloor)"
      : "BaseH + PocketOffset",
    "mm",
  );
  builder.setParam(
    "Floor",
    config.magnets
      ? "max(PocketOffset, MagnetDepth + MagnetFloor - BaseH)"
      : "PocketOffset",
  );
  builder.setParam("Lip", config.lipDesign === "none" ? "0" : "1");
  builder.setParam("MagnetD", lengthExpr(config.magnetDiameterMm));
  builder.setParam("MagnetDepth", lengthExpr(config.magnetDepthMm));
  builder.addParam("MagnetCut", "MagnetDepth + 0.2 mm", "mm");
  builder.addParam("CompartmentsX", countExpr(config.compartmentsX), "");
  builder.addParam("CompartmentsY", countExpr(config.compartmentsY), "");
  builder.addParam(
    "InteriorWall",
    lengthExpr(config.interiorWallThicknessMm),
    "mm",
  );
  const magnetHole = builder.feature("MagnetHole");
  magnetHole.depth = "MagnetCut";
  magnetHole.position = [7.75, 7.75, 0];
  magnetHole.at = ["Cell - MagnetPitch/2", "Cell - MagnetPitch/2", 0];
  magnetHole.direction = [0, 0, 1];
  const pockets = cutoutPockets(
    document,
    feature,
    config,
    options.clipFootprintMm,
  );
  const filled =
    config.binStyle === "filled" ||
    pockets.length > 0 ||
    document.tools.some((tool) => tool.meshCutoutMode === "3d" || tool.meshBoundsMm);
  const trayClosed =
    filled || config.compartmentsX > 1 || config.compartmentsY > 1;
  const irregular = binIsIrregular(config);
  builder.setSuppressed("Cavity", trayClosed);
  builder.setSuppressed("MagnetHole", !config.magnets || irregular);
  builder.setSuppressed("MagnetHoles", !config.magnets || irregular);
  if (irregular && config.magnets) {
    let holeIndex = 0;
    const occupied = normalizeOccupancy(
      config.unitsX,
      config.unitsY,
      config.occupiedCells,
    );
    for (const cell of occupied) {
      const center = cellCenterMm(cell.col, cell.row, binProfile(config));
      const cx = center.x - GRIDFINITY.binClearanceMm / 2;
      const cy = center.y - GRIDFINITY.binClearanceMm / 2;
      for (const offset of magnetCentersInCell(binProfile(config))) {
        holeIndex += 1;
        builder.addFeature({
          name: `MagnetHole${holeIndex}`,
          type: "hole",
          position: [cx + offset.x, cy + offset.y, 0],
          at: [
            lengthExpr(cx + offset.x),
            lengthExpr(cy + offset.y),
            "0 mm",
          ],
          direction: [0, 0, 1],
          diameter: "MagnetD",
          depth: "MagnetCut",
          hole: { type: "simple" },
        });
      }
    }
  }
  const bodySketch = builder.feature("BodySketch").plane as { distance?: string };
  bodySketch.distance = "BaseH";
  const body = builder.feature("Body");
  const bodyExtent = body.extent as { distance?: string };
  bodyExtent.distance = "BodyH + LipRaise";
  if (irregular) {
    builder.feature("BodySketch").sketch = closedRingSketch(binOuterRing(config));
  }
  const cavityRing = cavityRingExprs(config);
  const cavitySketch = builder.feature("CavitySketch");
  cavitySketch.plane = xyPlane("Height - Lip * LipH + 1 mm");
  cavitySketch.sketch = irregular
    ? closedRingSketch(binCavityRing(config))
    : polygonSketch(cavityRing.points, cavityRing.exprs);
  const cavity = builder.feature("Cavity");
  const cavityExtent = cavity.extent as { distance?: string };
  cavityExtent.distance = "BodyH - Floor + 1 mm";
  if (config.screws && irregular) {
    let screwIndex = 0;
    const occupied = normalizeOccupancy(
      config.unitsX,
      config.unitsY,
      config.occupiedCells,
    );
    for (const cell of occupied) {
      const center = cellCenterMm(cell.col, cell.row, binProfile(config));
      const cx = center.x - GRIDFINITY.binClearanceMm / 2;
      const cy = center.y - GRIDFINITY.binClearanceMm / 2;
      for (const offset of magnetCentersInCell(binProfile(config))) {
        screwIndex += 1;
        builder.addFeature({
          name: `ScrewHole${screwIndex}`,
          type: "hole",
          position: [cx + offset.x, cy + offset.y, -0.2],
          at: [
            lengthExpr(cx + offset.x),
            lengthExpr(cy + offset.y),
            "-0.2 mm",
          ],
          direction: [0, 0, 1],
          diameter: `${GRIDFINITY.screwDiameterMm} mm`,
          depth: "BaseH + 0.6 mm",
          hole: { type: "simple" },
        });
      }
    }
  } else if (config.screws) {
    const screwId = builder.addFeature({
      name: "ScrewHole",
      type: "hole",
      position: [7.75, 7.75, -0.2],
      at: ["Cell - MagnetPitch/2", "Cell - MagnetPitch/2", "-0.2 mm"],
      direction: [0, 0, 1],
      diameter: `${GRIDFINITY.screwDiameterMm} mm`,
      depth: "BaseH + 0.6 mm",
      hole: { type: "simple" },
    });
    builder.addFeature({
      name: "ScrewHoles",
      type: "pattern",
      features: [screwId],
      pattern: {
        type: "rectangular",
        dir1: [1, 0, 0],
        count1: "2 * UnitsX",
        spacing1: "26 mm",
        dir2: [0, 1, 0],
        count2: "2 * UnitsY",
        spacing2: "26 mm",
        distance1: "count_list",
        distance2: "count_list",
        spacing_list1: ["MagnetPitch", "Grid - MagnetPitch"],
        spacing_list2: ["MagnetPitch", "Grid - MagnetPitch"],
      },
      blend_copies_together: true,
    });
  }
  addStackingLip(builder, config, trayClosed);
  addTopText(builder, document, feature, config, options);
  builder.doc.features = builder.doc.features.filter(
    (item) => item.name !== "CavitySketch" && item.name !== "Cavity",
  );
  builder.doc.features.push(cavitySketch, cavity);
  addRimRaiseCollar(builder, config);
  addDividerPockets(builder, config);
  if (!filled) {
    addLiteScoops(builder, config);
    addLabelLedges(builder, config);
    addFingerScoops(builder, config);
  }
  appendPocketCuts(builder, pockets);
  appendMeshCavities(builder, document, feature, config, options);
  return { doc: builder.doc, blobs: builder.blobs };
}
