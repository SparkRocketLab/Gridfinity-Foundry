import {
  GRIDFINITY,
  PEANUT,
  baseplateOuterSizeMm,
  cellCenterMm,
  cornerPadHeightMm,
  magnetCentersInCell,
  peanutSlotHasInteriorBacking,
  peanutSlotsForSegment,
  type PeanutSlotSite,
} from "@gridfinity-studio/gridfinity";
import baseplateTemplate from "../templates/baseplate.json" with { type: "json" };
import {
  cloneDocument,
  countExpr,
  lengthExpr,
  SolidCraftBuilder,
} from "./document.js";
import { halfPeanutSlot, peanutOutlineAt } from "./peanut.js";
import {
  polygonSketch,
  roundedRectSketch,
  xyPlane,
} from "./sketches.js";

import type { SolidCraftDocument } from "./types.js";
import type { BaseplateConfig } from "./translate.js";
import { socketPocketRing } from "./peanutPads.js";
import { ultralightRing } from "./ultralight.js";

function replaceBlankWithRounded(
  builder: SolidCraftBuilder,
  widthMm: number,
  depthMm: number,
  heightExpr: string,
): void {
  const blank = builder.feature("Blank");
  const radius = Math.min(
    GRIDFINITY.socketCornerRadiusMm,
    widthMm / 2,
    depthMm / 2,
  );
  const sketchId = builder.takeFeatureId();
  const blankId = blank.id ?? 1;
  builder.doc.features = builder.doc.features.filter(
    (feature) => feature.name !== "Blank",
  );
  builder.doc.features.unshift(
    {
      id: sketchId,
      name: "BlankSketch",
      suppressed: false,
      type: "sketch",
      plane: xyPlane("0 mm"),
      sketch: roundedRectSketch({
        x0: 0,
        y0: 0,
        x1: widthMm,
        y1: depthMm,
        radius,
        x1Expr: "Width",
        y1Expr: "Depth",
        radiusParam: "CornerR",
      }),
    },
    {
      id: blankId,
      name: "Blank",
      suppressed: false,
      type: "extrude",
      sketch: sketchId,
      profiles: { type: "all" },
      extent: {
        distance: heightExpr,
        convention: "total_distance",
        direction: "positive",
      },
      operation: "new_body",
      body_names: ["Plate"],
      requested_body_names: ["Plate"],
    },
  );
}

function plateProfile(config: BaseplateConfig) {
  return {
    gridSizeMm: config.gridSizeMm,
    heightUnitMm: GRIDFINITY.heightUnitMm,
    magnetDiameterMm: config.magnetDiameterMm,
    magnetDepthMm: config.magnetDepthMm,
  };
}

function plateSpacers(config: BaseplateConfig) {
  return {
    westMm: config.spacerWestMm,
    eastMm: config.spacerEastMm,
    southMm: config.spacerSouthMm,
    northMm: config.spacerNorthMm,
  };
}

function peanutPadSites(config: BaseplateConfig): PeanutSlotSite[] {
  if (!config.interconnects) {
    return [];
  }
  const radius = Math.min(
    GRIDFINITY.socketCornerRadiusMm,
    (config.columns * config.gridSizeMm + config.spacerWestMm + config.spacerEastMm) / 2,
    (config.rows * config.gridSizeMm + config.spacerSouthMm + config.spacerNorthMm) / 2,
  );
  return peanutSlotsForSegment(
    config.columns,
    config.rows,
    plateProfile(config),
    plateSpacers(config),
    radius,
  ).filter(
    (site) =>
      !peanutSlotHasInteriorBacking(
        site,
        config.columns,
        config.rows,
        plateProfile(config),
        plateSpacers(config),
      ),
  );
}

function cellPadSites(
  cx: number,
  cy: number,
  pitch: number,
  sites: PeanutSlotSite[],
): PeanutSlotSite[] {
  return sites.filter((site) => {
    const ox = Math.cos(site.outwardAngleRad);
    const oy = Math.sin(site.outwardAngleRad);
    const siteOut = (site.x - cx) * ox + (site.y - cy) * oy;
    return Math.abs(siteOut - pitch / 2) <= 1;
  });
}

function socketLevels(padHeight: number): Array<{ z: number; inset: number }> {
  return [
    { z: -0.4, inset: GRIDFINITY.socketBigTaperMm + GRIDFINITY.socketSmallTaperMm },
    { z: padHeight + GRIDFINITY.socketSmallTaperMm, inset: GRIDFINITY.socketBigTaperMm },
    {
      z: padHeight + GRIDFINITY.socketHeightMm - GRIDFINITY.socketBigTaperMm,
      inset: GRIDFINITY.socketBigTaperMm,
    },
    { z: padHeight + GRIDFINITY.socketHeightMm + 0.4, inset: 0 },
  ];
}

function cutSocketCell(
  builder: SolidCraftBuilder,
  name: string,
  ringAt: (inset: number) => ReturnType<typeof socketPocketRing>,
  levels: Array<{ z: number; inset: number }>,
): number[] {
  const sketchIds = levels.map((level, index) =>
    builder.addFeature({
      name: `${name}L${index + 1}`,
      type: "sketch",
      plane: xyPlane(lengthExpr(level.z)),
      sketch: polygonSketch(ringAt(level.inset)),
    }),
  );
  const lowerId = builder.addFeature({
    name: `${name}Lower`,
    type: "loft",
    sections: [
      { sketch: sketchIds[0], profiles: { type: "all" } },
      { sketch: sketchIds[1], profiles: { type: "all" } },
    ],
    operation: "cut",
  });
  const wallId = builder.addFeature({
    name: `${name}Wall`,
    type: "extrude",
    sketch: sketchIds[1],
    profiles: { type: "all" },
    extent: {
      distance: "SocketH - SmallTaper - BigTaper",
      convention: "total_distance",
      direction: "positive",
    },
    operation: "cut",
  });
  const upperId = builder.addFeature({
    name: `${name}Upper`,
    type: "loft",
    sections: [
      { sketch: sketchIds[2], profiles: { type: "all" } },
      { sketch: sketchIds[3], profiles: { type: "all" } },
    ],
    operation: "cut",
  });
  return [lowerId, wallId, upperId];
}

function addUltralightSockets(
  builder: SolidCraftBuilder,
  config: BaseplateConfig,
  padHeight: number,
): void {
  if (!config.ultralight) {
    return;
  }
  builder.setSuppressed("Socket", true);
  builder.setSuppressed("Sockets", true);
  const pitch = config.gridSizeMm;
  const levels = socketLevels(padHeight);
  const padSites = peanutPadSites(config);
  if (padSites.length > 0) {
    let cell = 0;
    for (let row = 0; row < config.rows; row += 1) {
      for (let col = 0; col < config.columns; col += 1) {
        cell += 1;
        const cx = config.spacerWestMm + (col + 0.5) * pitch;
        const cy = config.spacerSouthMm + (row + 0.5) * pitch;
        const local = cellPadSites(cx, cy, pitch, padSites);
        cutSocketCell(
          builder,
          `UltraSockC${cell}`,
          (inset) => socketPocketRing(cx, cy, pitch, inset, true, local),
          levels,
        );
      }
    }
    return;
  }
  const sketchIds: number[] = [];
  levels.forEach((level, index) => {
    const mid = Math.min(level.inset, GRIDFINITY.ultralightWallMm / 2);
    const ring = ultralightRing(
      config.spacerWestMm + pitch / 2,
      config.spacerSouthMm + pitch / 2,
      pitch,
      level.inset,
      mid,
    );
    sketchIds.push(
      builder.addFeature({
        name: `UltraSock${index + 1}`,
        type: "sketch",
        plane: xyPlane(lengthExpr(level.z)),
        sketch: polygonSketch(ring),
      }),
    );
  });
  const lowerId = builder.addFeature({
    name: "UltralightSocket",
    type: "loft",
    sections: [
      { sketch: sketchIds[0], profiles: { type: "all" } },
      { sketch: sketchIds[1], profiles: { type: "all" } },
    ],
    operation: "cut",
  });
  const wallId = builder.addFeature({
    name: "UltralightWall",
    type: "extrude",
    sketch: sketchIds[1],
    profiles: { type: "all" },
    extent: {
      distance: "SocketH - SmallTaper - BigTaper",
      convention: "total_distance",
      direction: "positive",
    },
    operation: "cut",
  });
  const upperId = builder.addFeature({
    name: "UltralightUpper",
    type: "loft",
    sections: [
      { sketch: sketchIds[2], profiles: { type: "all" } },
      { sketch: sketchIds[3], profiles: { type: "all" } },
    ],
    operation: "cut",
  });
  builder.addFeature({
    name: "UltralightSockets",
    type: "pattern",
    features: [lowerId, wallId, upperId],
    pattern: {
      type: "rectangular",
      dir1: [1, 0, 0],
      count1: "Columns",
      spacing1: "Grid",
      dir2: [0, 1, 0],
      count2: "Rows",
      spacing2: "Grid",
    },
    blend_copies_together: true,
  });
}

function addRuledSockets(
  builder: SolidCraftBuilder,
  config: BaseplateConfig,
  padHeight: number,
): void {
  builder.setSuppressed("Socket", true);
  builder.setSuppressed("Sockets", true);
  const padSites = peanutPadSites(config);
  if (padSites.length > 0) {
    const pitch = config.gridSizeMm;
    const levels = socketLevels(padHeight);
    let cell = 0;
    for (let row = 0; row < config.rows; row += 1) {
      for (let col = 0; col < config.columns; col += 1) {
        cell += 1;
        const cx = config.spacerWestMm + (col + 0.5) * pitch;
        const cy = config.spacerSouthMm + (row + 0.5) * pitch;
        const local = cellPadSites(cx, cy, pitch, padSites);
        cutSocketCell(
          builder,
          `SockC${cell}`,
          (inset) => socketPocketRing(cx, cy, pitch, inset, false, local),
          levels,
        );
      }
    }
    return;
  }
  const sockA = builder.feature("SockA");
  const sockB = builder.feature("SockB");
  const sockC = builder.feature("SockC");
  const sockD = builder.feature("SockD");
  const lowerId = builder.addFeature({
    name: "SockLower",
    type: "loft",
    sections: [
      { sketch: sockA.id, profiles: { type: "all" } },
      { sketch: sockB.id, profiles: { type: "all" } },
    ],
    operation: "cut",
  });
  const wallId = builder.addFeature({
    name: "SockWall",
    type: "extrude",
    sketch: sockB.id,
    profiles: { type: "all" },
    extent: {
      distance: "SocketH - SmallTaper - BigTaper",
      convention: "total_distance",
      direction: "positive",
    },
    operation: "cut",
  });
  const upperId = builder.addFeature({
    name: "SockUpper",
    type: "loft",
    sections: [
      { sketch: sockC.id, profiles: { type: "all" } },
      { sketch: sockD.id, profiles: { type: "all" } },
    ],
    operation: "cut",
  });
  builder.addFeature({
    name: "RuledSockets",
    type: "pattern",
    features: [lowerId, wallId, upperId],
    pattern: {
      type: "rectangular",
      dir1: [1, 0, 0],
      count1: "Columns",
      spacing1: "Grid",
      dir2: [0, 1, 0],
      count2: "Rows",
      spacing2: "Grid",
    },
    blend_copies_together: true,
  });
  void padHeight;
}

function addPadsAndHoles(
  builder: SolidCraftBuilder,
  config: BaseplateConfig,
  padHeight: number,
): void {
  if (padHeight <= 0) {
    return;
  }
  builder.addParam("PadH", lengthExpr(padHeight), "mm");
  builder.addParam("PadSize", lengthExpr(GRIDFINITY.cornerPadSizeMm), "mm");
  builder.addParam("MagnetPitch", lengthExpr(GRIDFINITY.magnetPitchMm), "mm");
  builder.addParam("MagnetD", lengthExpr(config.magnetDiameterMm), "mm");
  builder.addParam("MagnetDepth", lengthExpr(config.magnetDepthMm), "mm");
  const pitch = config.gridSizeMm;
  const first = cellCenterMm(0, 0, {
    gridSizeMm: pitch,
    heightUnitMm: GRIDFINITY.heightUnitMm,
    magnetDiameterMm: config.magnetDiameterMm,
    magnetDepthMm: config.magnetDepthMm,
  });
  const magnet = magnetCentersInCell()[0]!;
  const px = config.spacerWestMm + first.x + magnet.x;
  const py = config.spacerSouthMm + first.y + magnet.y;
  const padR = Math.min(GRIDFINITY.cornerPadRadiusMm, GRIDFINITY.cornerPadSizeMm / 2 - 0.2);
  builder.addParam("PadR", lengthExpr(padR), "mm");
  const sketchId = builder.addFeature({
    name: "CornerPadSketch",
    type: "sketch",
    plane: xyPlane("0 mm"),
    sketch: roundedRectSketch({
      x0: px - GRIDFINITY.cornerPadSizeMm / 2,
      y0: py - GRIDFINITY.cornerPadSizeMm / 2,
      x1: px + GRIDFINITY.cornerPadSizeMm / 2,
      y1: py + GRIDFINITY.cornerPadSizeMm / 2,
      radius: padR,
      radiusParam: "PadR",
    }),
  });
  const padId = builder.addFeature({
    name: "CornerPad",
    type: "extrude",
    sketch: sketchId,
    profiles: { type: "all" },
    extent: {
      distance: "PadH",
      convention: "total_distance",
      direction: "positive",
    },
    operation: "join",
  });
  if (config.screws) {
    builder.addFeature({
      name: "ScrewHole",
      type: "hole",
      position: config.magnets ? [px, py, 0] : [px, py, padHeight],
      direction: config.magnets ? [0, 0, 1] : [0, 0, -1],
      diameter: `${GRIDFINITY.screwDiameterMm} mm`,
      depth: config.magnets
        ? `${GRIDFINITY.magnetFloorMm + 0.6} mm`
        : "PadH + 0.6 mm",
      hole: config.magnets
        ? { type: "simple" }
        : {
            type: "countersink",
            cs_diameter: `${GRIDFINITY.screwCountersinkDiameterMm} mm`,
            cs_angle: "90 deg",
          },
    });
  }
  if (config.magnets) {
    builder.addFeature({
      name: "MagnetPocket",
      type: "hole",
      position: [px, py, padHeight],
      direction: [0, 0, -1],
      diameter: "MagnetD",
      depth: `PadH - ${GRIDFINITY.magnetFloorMm} mm`,
      hole: { type: "simple" },
    });
    builder.addFeature({
      name: "MagnetOvercut",
      type: "hole",
      position: [px, py, padHeight],
      direction: [0, 0, 1],
      diameter: "MagnetD",
      depth: "0.4 mm",
      hole: { type: "simple" },
    });
  }
  const holeFeatures = builder.doc.features
    .filter(
      (feature) =>
        feature.name === "MagnetPocket" ||
        feature.name === "MagnetOvercut" ||
        feature.name === "ScrewHole",
    )
    .map((feature) => feature.id!)
    .filter((id) => id != null);
  builder.addFeature({
    name: "CornerPads",
    type: "pattern",
    features: [padId, ...holeFeatures],
    pattern: {
      type: "rectangular",
      dir1: [1, 0, 0],
      count1: "2 * Columns",
      spacing1: "26 mm",
      dir2: [0, 1, 0],
      count2: "2 * Rows",
      spacing2: "26 mm",
      distance1: "count_list",
      distance2: "count_list",
      spacing_list1: ["MagnetPitch", "Grid - MagnetPitch"],
      spacing_list2: ["MagnetPitch", "Grid - MagnetPitch"],
    },
    blend_copies_together: true,
  });
}

function addPeanuts(
  builder: SolidCraftBuilder,
  config: BaseplateConfig,
  heightMm: number,
): void {
  if (!config.interconnects) {
    return;
  }
  const radius = Math.min(
    GRIDFINITY.socketCornerRadiusMm,
    (config.columns * config.gridSizeMm + config.spacerWestMm + config.spacerEastMm) / 2,
    (config.rows * config.gridSizeMm + config.spacerSouthMm + config.spacerNorthMm) / 2,
  );
  const slots = peanutSlotsForSegment(
    config.columns,
    config.rows,
    {
      gridSizeMm: config.gridSizeMm,
      heightUnitMm: GRIDFINITY.heightUnitMm,
      magnetDiameterMm: config.magnetDiameterMm,
      magnetDepthMm: config.magnetDepthMm,
    },
    {
      westMm: config.spacerWestMm,
      eastMm: config.spacerEastMm,
      southMm: config.spacerSouthMm,
      northMm: config.spacerNorthMm,
    },
    radius,
  );
  slots.forEach((site, index) => {
    const n = index + 1;
    const ring = halfPeanutSlot(site.x, site.y, site.outwardAngleRad);
    const sketchId = builder.addFeature({
      name: `PeanutSlot${n}Sketch`,
      type: "sketch",
      plane: xyPlane("-1 mm"),
      sketch: polygonSketch(ring),
    });
    builder.addFeature({
      name: `PeanutSlot${n}`,
      type: "extrude",
      sketch: sketchId,
      profiles: { type: "all" },
      extent: {
        distance: lengthExpr(heightMm + 2),
        convention: "total_distance",
        direction: "positive",
      },
      operation: "cut",
    });
  });
  const keyCount = slots.length + Math.max(0, config.peanutExtraCount);
  const width =
    config.columns * config.gridSizeMm + config.spacerWestMm + config.spacerEastMm;
  for (let i = 0; i < keyCount; i += 1) {
    const n = i + 1;
    const cx = width + PEANUT.stripGapMm + PEANUT.lobeRadiusMm + i * (PEANUT.centerSpacingMm + 2 * PEANUT.lobeRadiusMm + PEANUT.peanutGapMm);
    const cy = PEANUT.lobeRadiusMm + 2;
    const ring = peanutOutlineAt(cx, cy, 0, true);
    const sketchId = builder.addFeature({
      name: `PeanutKey${n}Sketch`,
      type: "sketch",
      plane: xyPlane("0 mm"),
      sketch: polygonSketch(ring),
    });
    builder.addFeature({
      name: `PeanutKey${n}`,
      type: "extrude",
      sketch: sketchId,
      profiles: { type: "all" },
      extent: {
        distance: lengthExpr(PEANUT.heightMm),
        convention: "total_distance",
        direction: "positive",
      },
      operation: "new_body",
      body_names: [`Peanut${n}`],
    });
  }
}

export function buildBaseplateDesign(config: BaseplateConfig): SolidCraftDocument {
  const builder = new SolidCraftBuilder(
    cloneDocument(baseplateTemplate as SolidCraftDocument),
  );
  builder.setName(config.title);
  builder.setParam("Grid", lengthExpr(config.gridSizeMm));
  builder.setParam("Columns", countExpr(config.columns));
  builder.setParam("Rows", countExpr(config.rows));
  builder.setParam("West", lengthExpr(config.spacerWestMm));
  builder.setParam("East", lengthExpr(config.spacerEastMm));
  builder.setParam("South", lengthExpr(config.spacerSouthMm));
  builder.setParam("North", lengthExpr(config.spacerNorthMm));
  builder.setParam("SocketTip", "0 mm");
  const padHeight = cornerPadHeightMm(config.magnets, config.screws, {
    gridSizeMm: config.gridSizeMm,
    heightUnitMm: GRIDFINITY.heightUnitMm,
    magnetDiameterMm: config.magnetDiameterMm,
    magnetDepthMm: config.magnetDepthMm,
  });
  const outer = baseplateOuterSizeMm(
    config.columns,
    config.rows,
    {
      gridSizeMm: config.gridSizeMm,
      heightUnitMm: GRIDFINITY.heightUnitMm,
      magnetDiameterMm: config.magnetDiameterMm,
      magnetDepthMm: config.magnetDepthMm,
    },
    {
      westMm: config.spacerWestMm,
      eastMm: config.spacerEastMm,
      southMm: config.spacerSouthMm,
      northMm: config.spacerNorthMm,
    },
    { magnets: config.magnets, screws: config.screws },
  );
  builder.addParam("PadH", lengthExpr(padHeight), "mm");
  builder.addParam("PlateH", "SocketH + PadH", "mm");
  replaceBlankWithRounded(builder, outer.widthMm, outer.depthMm, "PlateH");
  const sockA = builder.feature("SockA").plane as { distance?: string };
  const sockB = builder.feature("SockB").plane as { distance?: string };
  const sockC = builder.feature("SockC").plane as { distance?: string };
  const sockD = builder.feature("SockD").plane as { distance?: string };
  sockA.distance = "-0.4 mm";
  sockD.distance = "PlateH + 0.4 mm";
  if (padHeight > 0) {
    sockB.distance = "PadH + SmallTaper";
    sockC.distance = "PadH + SocketH - BigTaper";
  }
  if (!config.ultralight) {
    addRuledSockets(builder, config, padHeight);
  }
  addUltralightSockets(builder, config, padHeight);
  addPadsAndHoles(builder, config, padHeight);
  addPeanuts(builder, config, outer.heightMm);
  return builder.doc;
}
