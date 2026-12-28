import type { Transform2D, Vec2 } from "@gridfinity-studio/document";
import { applyTransform2D } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  cellCenterMm,
  fingerNotchPoints,
  footprintMm,
  magnetCentersInCell,
  stackingLipProfileLevelsMm,
  TOP_TEXT_EXTRUDE_MM,
  TOP_TEXT_FUSE_OVERLAP_MM,
} from "@gridfinity-studio/gridfinity";
import {
  draw,
  drawRoundedRectangle,
  makeCompound,
  makeCylinder,
  makeSphere,
  type Shape3D,
} from "replicad";
import {
  rectRingWithCornerRadii,
  type BuiltMesh,
} from "../baseplate/meshBuilder.js";
import { uniqueRing } from "../uniqueRing.js";
import type { InsertMeshParams } from "./buildInsertMesh.js";
import { asSolid } from "../opencascade/solid.js";
import { stepBytesFromShape, tessellateShape } from "./tessellate.js";
import {
  ALL_LIP_SIDES,
  cornerRadiiForLipSides,
  hasAllLipSides,
  hasAnyLipSide,
  type LipSides,
} from "./lipSides.js";
import { lipProfileRing } from "./stackingLip.js";
import {
  binFloorStack,
  fingerScoopSpecs,
  labelLedgeSpecs,
  lightweightScoopSpecs,
  pocketsWithOpenBinCavity,
  type FingerScoopSpec,
  type LabelLedgeSpec,
} from "./openBinCavity.js";
import {
  binHasCell,
  binInsetRing,
  binIsFullRectangle,
  binOuterRing,
} from "./binOutline.js";
import { ensureTopTextFont } from "./topTextFont.js";

export type InsertSolidResult = {
  mesh: BuiltMesh;
  step: Uint8Array;
  /** B-rep body kept for optional Manifold mesh-boolean STL cavities. */
  body: Shape3D;
  diagnostics: Array<{ message: string; severity: "error" | "warning" }>;
};

export type BuildInsertSolidOptions = {
  /**
   * Skip fine tessellation and STEP export. Used when Manifold will replace
   * the preview mesh (and faceted export comes from that mesh later).
   */
  skipMeshAndStep?: boolean;
  /** Tessellate the preview mesh and skip STEP. Download rebuilds solids later. */
  skipStep?: boolean;
  /** Keep the B-rep body and skip tessellation. Used when export only needs STEP. */
  skipMesh?: boolean;
};

function prismFromRing(points: Vec2[], zTop: number, heightMm: number): Shape3D {
  const ring = uniqueRing(points);
  if (ring.length < 3) {
    throw new Error("Pocket outline needs at least 3 points");
  }
  const first = ring[0]!;
  const pen = draw([first.x, first.y]);
  for (let i = 1; i < ring.length; i += 1) {
    const p = ring[i]!;
    pen.lineTo([p.x, p.y]);
  }
  const travel = Math.max(0.4, heightMm);
  return asSolid(pen.close().sketchOnPlane("XY", zTop).extrude(-travel));
}

/** Clean near-duplicate vertices that make STEP wires self-intersect. */
function cleanRing(points: Vec2[], minDistMm = 0.05): Vec2[] {
  const cleaned: Vec2[] = [];
  for (const p of points) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) >= minDistMm) {
      cleaned.push(p);
    }
  }
  if (cleaned.length >= 3) {
    const first = cleaned[0]!;
    const last = cleaned[cleaned.length - 1]!;
    if (Math.hypot(first.x - last.x, first.y - last.y) < minDistMm) {
      cleaned.pop();
    }
  }
  return cleaned;
}

function ringToDrawing(points: Vec2[]) {
  const ring = cleanRing(uniqueRing(points));
  if (ring.length < 3) {
    throw new Error("Text outline needs at least 3 points");
  }
  const first = ring[0]!;
  const pen = draw([first.x, first.y]);
  for (let i = 1; i < ring.length; i += 1) {
    const p = ring[i]!;
    pen.lineTo([p.x, p.y]);
  }
  return pen.close();
}

/**
 * Extrude a glyph contour (outer − holes) as one solid. Starts below the rim
 * so fuse into the tray has volumetric overlap instead of a coplanar glue
 * surface (which STEP importers often treat as a floating cantilever).
 */
function embossContour(
  outer: Vec2[],
  holes: Vec2[][],
  cavityTopZ: number,
): Shape3D {
  const overlap = TOP_TEXT_FUSE_OVERLAP_MM;
  const zBase = cavityTopZ - overlap;
  const height = TOP_TEXT_EXTRUDE_MM + overlap;
  let drawing = ringToDrawing(outer);
  for (const hole of holes) {
    const cleaned = cleanRing(uniqueRing(hole));
    if (cleaned.length < 3) {
      continue;
    }
    try {
      drawing = drawing.cut(ringToDrawing(cleaned));
    } catch {
      // Skip pathological counters rather than aborting the whole letter.
    }
  }
  return asSolid(drawing.sketchOnPlane("XY", zBase).extrude(height));
}

/** Ruled frustum from rib opening down to the smaller scoop floor. */
function chamferScoopCutter(scoop: {
  topPoints: Vec2[];
  bottomPoints: Vec2[];
  ribZ: number;
  scoopZ: number;
}): Shape3D {
  const top = sketchFromRing(scoop.topPoints, scoop.ribZ + 0.25);
  const bottom = sketchFromRing(scoop.bottomPoints, scoop.scoopZ);
  if (!("loftWith" in top) || typeof top.loftWith !== "function") {
    throw new Error("OpenCascade sketch does not support loft");
  }
  return asSolid(top.loftWith(bottom as never, { ruled: true }));
}

function applySlotTransform(shape: Shape3D, transform: Transform2D): Shape3D {
  let next = shape;
  const sx = transform.scale.x || 1;
  const sy = transform.scale.y || 1;
  if (Math.abs(sx - 1) > 1e-6 || Math.abs(sy - 1) > 1e-6) {
    const uniform = (Math.abs(sx) + Math.abs(sy)) / 2;
    next = next.scale(uniform);
  }
  if (transform.mirrored) {
    next = next.mirror("YZ");
  }
  if (Math.abs(transform.rotationDeg) > 1e-6) {
    next = next.rotate(transform.rotationDeg, [0, 0, 0], [0, 0, 1]);
  }
  return next.translate(transform.translation.x, transform.translation.y, 0);
}

function notchCutter(
  slot: { transform: Transform2D; lengthMm: number; diameterMm: number },
  depthMm: number,
  topZ: number,
): Shape3D {
  const diameter = Math.max(1, slot.diameterMm);
  const depth = Math.max(0.4, depthMm);
  const radius = Math.min(diameter / 2, depth);
  const length = Math.max(diameter, slot.lengthMm);
  const halfStraight = Math.max(0, length - diameter) / 2;
  const floorZ = topZ - depth;
  const troughTop = floorZ + radius;
  const local = fingerNotchPoints(diameter, length);
  let cutter = prismFromRing(local, topZ + 1, topZ + 1 - troughTop + 0.2);
  if (halfStraight > 0.05) {
    cutter = cutter.fuse(
      makeCylinder(radius, 2 * halfStraight, [-halfStraight, 0, troughTop], [1, 0, 0]),
    );
  }
  cutter = cutter.fuse(makeSphere(radius).translate(halfStraight, 0, troughTop));
  cutter = cutter.fuse(makeSphere(radius).translate(-halfStraight, 0, troughTop));
  return applySlotTransform(cutter, slot.transform);
}

function sketchFromRing(points: Vec2[], zMm: number) {
  const ring = uniqueRing(points);
  if (ring.length < 3) {
    throw new Error("Outline needs at least 3 points");
  }
  const first = ring[0]!;
  const pen = draw([first.x, first.y]);
  for (let i = 1; i < ring.length; i += 1) {
    const p = ring[i]!;
    pen.lineTo([p.x, p.y]);
  }
  return pen.close().sketchOnPlane("XY", zMm);
}

function trayBody(params: InsertMeshParams, topZ: number): Shape3D {
  const { unitsX, unitsY, profile, tray } = params;
  const outer = footprintMm(unitsX, unitsY, profile);
  const shrink = tray ? 0 : 0.8;
  const widthMm = outer.widthMm - shrink;
  const depthMm = outer.depthMm - shrink;
  const baseZ = tray ? GRIDFINITY.baseThicknessMm : 0;
  const radius = Math.min(GRIDFINITY.socketCornerRadiusMm, widthMm / 4, depthMm / 4);
  const lipSides = params.lipSides ?? ALL_LIP_SIDES;
  const corners = cornerRadiiForLipSides(lipSides, radius);
  let body: Shape3D;
  if (!binIsFullRectangle(params)) {
    body = asSolid(
      sketchFromRing(
        binOuterRing(params, widthMm, depthMm, radius, lipSides),
        baseZ,
      ).extrude(Math.max(0.4, topZ - baseZ)),
    );
  } else if (hasAllLipSides(lipSides)) {
    body = asSolid(
      drawRoundedRectangle(widthMm, depthMm, radius)
        .translate(widthMm / 2, depthMm / 2)
        .sketchOnPlane("XY", baseZ)
        .extrude(Math.max(0.4, topZ - baseZ)),
    );
  } else {
    const outline = rectRingWithCornerRadii(
      widthMm / 2,
      depthMm / 2,
      widthMm,
      depthMm,
      corners,
      0,
      8,
    ).map((p) => ({ x: p.x, y: p.y }));
    body = asSolid(
      sketchFromRing(outline, baseZ).extrude(Math.max(0.4, topZ - baseZ)),
    );
  }
  if (!tray) {
    return body;
  }
  const pitch = profile.gridSizeMm;
  const cupBottom =
    pitch - 2 * (GRIDFINITY.socketBigTaperMm + GRIDFINITY.binClearanceMm / 2);
  const cupTop = pitch - GRIDFINITY.binClearanceMm;
  const rBot = Math.max(GRIDFINITY.socketCornerRadiusMm - GRIDFINITY.socketBigTaperMm, 0.8);
  const rTop = GRIDFINITY.socketCornerRadiusMm;
  for (let col = 0; col < unitsX; col += 1) {
    for (let row = 0; row < unitsY; row += 1) {
      if (!binHasCell(params, col, row)) {
        continue;
      }
      const c = cellCenterMm(col, row, profile);
      const cx = c.x - GRIDFINITY.binClearanceMm / 2;
      const cy = c.y - GRIDFINITY.binClearanceMm / 2;
      const bottomSketch = drawRoundedRectangle(cupBottom, cupBottom, rBot)
        .translate(cx, cy)
        .sketchOnPlane("XY", 0);
      const topSketch = drawRoundedRectangle(cupTop, cupTop, rTop)
        .translate(cx, cy)
        .sketchOnPlane("XY", baseZ);
      if (!("loftWith" in bottomSketch) || typeof bottomSketch.loftWith !== "function") {
        throw new Error("OpenCascade sketch does not support loft");
      }
      body = asSolid(body.fuse(bottomSketch.loftWith(topSketch as never, { ruled: true })));
    }
  }
  return body;
}

function lipSection(
  widthMm: number,
  depthMm: number,
  radius: number,
  insetMm: number,
  zMm: number,
  sides?: LipSides,
) {
  const inset = Math.max(0, insetMm);
  if (!sides || hasAllLipSides(sides)) {
    const w = Math.max(widthMm - 2 * inset, widthMm * 0.15);
    const d = Math.max(depthMm - 2 * inset, depthMm * 0.15);
    const r = Math.max(radius - inset, 0.1);
    return drawRoundedRectangle(w, d, r)
      .translate(widthMm / 2, depthMm / 2)
      .sketchOnPlane("XY", zMm);
  }
  const outline = lipProfileRing(
    widthMm,
    depthMm,
    sides,
    radius,
    inset,
    0,
    8,
  ).map((p) => ({ x: p.x, y: p.y }));
  return sketchFromRing(outline, zMm);
}

function stackingLipFromRing(outer: Vec2[], lipBaseZ: number): Shape3D {
  const overlap = GRIDFINITY.stackingLipOverlapMm;
  const baseZ = lipBaseZ - overlap;
  const peakZ = lipBaseZ + GRIDFINITY.stackingLipHeightMm;
  const levels = stackingLipProfileLevelsMm();
  const outerBottom = sketchFromRing(outer, baseZ);
  const outerTop = sketchFromRing(outer, peakZ);
  if (!("loftWith" in outerBottom) || typeof outerBottom.loftWith !== "function") {
    throw new Error("OpenCascade sketch does not support loft");
  }
  const shell = asSolid(outerBottom.loftWith(outerTop as never, { ruled: true }));
  const innerSketches = levels.map((level) => {
    const inset = level.insetMm <= 1e-6 ? 0.05 : level.insetMm;
    return sketchFromRing(
      binInsetRing(outer, inset),
      lipBaseZ + level.zMm - (level.zMm <= 0 ? overlap : 0),
    );
  });
  const [innerFirst, ...innerRest] = innerSketches;
  if (
    !innerFirst ||
    !("loftWith" in innerFirst) ||
    typeof innerFirst.loftWith !== "function"
  ) {
    throw new Error("OpenCascade sketch does not support loft");
  }
  const inner = asSolid(
    innerFirst.loftWith(innerRest as never, { ruled: true }),
  );
  return asSolid(shell.cut(inner));
}

function stackingLipSolid(
  widthMm: number,
  depthMm: number,
  radius: number,
  lipBaseZ: number,
  sides?: LipSides,
): Shape3D {
  const overlap = GRIDFINITY.stackingLipOverlapMm;
  const baseZ = lipBaseZ - overlap;
  const peakZ = lipBaseZ + GRIDFINITY.stackingLipHeightMm;
  const levels = stackingLipProfileLevelsMm();
  const outerBottom = lipSection(widthMm, depthMm, radius, 0, baseZ, sides);
  const outerTop = lipSection(widthMm, depthMm, radius, 0, peakZ, sides);
  if (!("loftWith" in outerBottom) || typeof outerBottom.loftWith !== "function") {
    throw new Error("OpenCascade sketch does not support loft");
  }
  const outer = asSolid(outerBottom.loftWith(outerTop as never, { ruled: true }));

  const innerSketches = levels.map((level) => {
    // Keep a hair of thickness at the peak so OCCT doesn't collapse the loft.
    const inset = level.insetMm <= 1e-6 ? 0.05 : level.insetMm;
    return lipSection(
      widthMm,
      depthMm,
      radius,
      inset,
      lipBaseZ + level.zMm - (level.zMm <= 0 ? overlap : 0),
      sides,
    );
  });
  const [innerFirst, ...innerRest] = innerSketches;
  if (
    !innerFirst ||
    !("loftWith" in innerFirst) ||
    typeof innerFirst.loftWith !== "function"
  ) {
    throw new Error("OpenCascade sketch does not support loft");
  }
  const inner = asSolid(
    innerFirst.loftWith(innerRest as never, { ruled: true }),
  );
  return asSolid(outer.cut(inner));
}

/**
 * Solid wall ring bridging the tray rim to a raised stacking-lip base so the
 * lip is not a floating shell when top text lifts the lip by 1 mm.
 */
function rimRaiseCollar(
  widthMm: number,
  depthMm: number,
  radius: number,
  wallThicknessMm: number,
  rimZ: number,
  lipBaseZ: number,
  sides?: LipSides,
): Shape3D {
  const raise = lipBaseZ - rimZ;
  if (raise <= 1e-6) {
    throw new Error("Rim raise collar needs a positive height");
  }
  const overlap = Math.max(GRIDFINITY.stackingLipOverlapMm, 0.15);
  const z0 = rimZ - overlap;
  const height = raise + overlap;
  const inset = Math.max(0.6, wallThicknessMm);
  const outer = hasAllLipSides(sides ?? ALL_LIP_SIDES)
    ? asSolid(
        drawRoundedRectangle(widthMm, depthMm, radius)
          .translate(widthMm / 2, depthMm / 2)
          .sketchOnPlane("XY", z0)
          .extrude(height),
      )
    : asSolid(
        sketchFromRing(
          lipProfileRing(widthMm, depthMm, sides!, radius, 0, 0, 8).map(
            (p) => ({ x: p.x, y: p.y }),
          ),
          z0,
        ).extrude(height),
      );
  const iw = Math.max(widthMm - 2 * inset, widthMm * 0.2);
  const id = Math.max(depthMm - 2 * inset, depthMm * 0.2);
  const ir = Math.max(0.1, radius - inset);
  const inner = asSolid(
    drawRoundedRectangle(iw, id, ir)
      .translate(widthMm / 2, depthMm / 2)
      .sketchOnPlane("XY", z0 - 0.05)
      .extrude(height + 0.1),
  );
  return asSolid(outer.cut(inner));
}

/** Remove whiskers on cut faces without eating into adjacent lip runs. */
function cutDisabledLipSides(
  body: Shape3D,
  widthMm: number,
  depthMm: number,
  cavityTopZ: number,
  sides: LipSides,
  diagnostics: InsertSolidResult["diagnostics"],
): Shape3D {
  if (hasAllLipSides(sides)) {
    return body;
  }
  // Hairline shave only — side-aware lip already omits cut-face lip volume.
  const cutDepth = 0.2;
  const z0 = cavityTopZ - 0.05;
  const h = GRIDFINITY.stackingLipHeightMm + 1;
  let next = body;

  const cutBox = (cx: number, cy: number, w: number, d: number): Shape3D =>
    asSolid(
      drawRoundedRectangle(w, d, 0.05)
        .translate(cx, cy)
        .sketchOnPlane("XY", z0)
        .extrude(h),
    );

  if (!sides.west) {
    next = cutSafe(
      next,
      cutBox(cutDepth / 2 - 0.05, depthMm / 2, cutDepth + 0.1, depthMm + 2),
      diagnostics,
      "west lip removal",
    );
  }
  if (!sides.east) {
    next = cutSafe(
      next,
      cutBox(
        widthMm - cutDepth / 2 + 0.05,
        depthMm / 2,
        cutDepth + 0.1,
        depthMm + 2,
      ),
      diagnostics,
      "east lip removal",
    );
  }
  if (!sides.south) {
    next = cutSafe(
      next,
      cutBox(widthMm / 2, cutDepth / 2 - 0.05, widthMm + 2, cutDepth + 0.1),
      diagnostics,
      "south lip removal",
    );
  }
  if (!sides.north) {
    next = cutSafe(
      next,
      cutBox(
        widthMm / 2,
        depthMm - cutDepth / 2 + 0.05,
        widthMm + 2,
        cutDepth + 0.1,
      ),
      diagnostics,
      "north lip removal",
    );
  }
  return next;
}

function cutSafe(
  body: Shape3D,
  tool: Shape3D,
  diagnostics: InsertSolidResult["diagnostics"],
  label: string,
): Shape3D {
  try {
    return body.cut(tool);
  } catch (error) {
    diagnostics.push({
      message:
        error instanceof Error
          ? `Skipped ${label}: ${error.message}`
          : `Skipped ${label}`,
      severity: "error",
    });
    return body;
  }
}

function asBooleanTool(shapes: Shape3D[]): Shape3D {
  if (shapes.length === 1) {
    return shapes[0]!;
  }
  return asSolid(makeCompound(shapes));
}

function cutAllSafe(
  body: Shape3D,
  tools: Array<{ shape: Shape3D; label: string }>,
  diagnostics: InsertSolidResult["diagnostics"],
): Shape3D {
  if (tools.length === 0) {
    return body;
  }
  try {
    return asSolid(body.cut(asBooleanTool(tools.map((tool) => tool.shape))));
  } catch {
    let next = body;
    for (const tool of tools) {
      next = cutSafe(next, tool.shape, diagnostics, tool.label);
    }
    return next;
  }
}

function cutMagnetAndScrewHoles(
  body: Shape3D,
  params: InsertMeshParams,
  diagnostics: InsertSolidResult["diagnostics"],
): Shape3D {
  if (!params.tray || (!params.magnets && params.screws !== true)) {
    return body;
  }
  const magnets = params.magnets;
  const screws = params.screws === true;
  const magnetR = params.profile.magnetDiameterMm / 2;
  const screwR = GRIDFINITY.screwDiameterMm / 2;
  const tools: Array<{ shape: Shape3D; label: string }> = [];
  for (let col = 0; col < params.unitsX; col += 1) {
    for (let row = 0; row < params.unitsY; row += 1) {
      if (!binHasCell(params, col, row)) {
        continue;
      }
      const c = cellCenterMm(col, row, params.profile);
      const cx = c.x - GRIDFINITY.binClearanceMm / 2;
      const cy = c.y - GRIDFINITY.binClearanceMm / 2;
      for (const m of magnetCentersInCell(params.profile)) {
        const x = cx + m.x;
        const y = cy + m.y;
        if (magnets) {
          tools.push({
            shape: makeCylinder(
              magnetR,
              params.profile.magnetDepthMm + 0.4,
              [x, y, -0.2],
              [0, 0, 1],
            ),
            label: "magnet hole",
          });
          if (screws) {
            tools.push({
              shape: makeCylinder(
                screwR,
                GRIDFINITY.baseThicknessMm + 0.6,
                [x, y, -0.2],
                [0, 0, 1],
              ),
              label: "screw hole",
            });
          }
        } else if (screws) {
          tools.push({
            shape: makeCylinder(
              screwR,
              GRIDFINITY.baseThicknessMm + 0.6,
              [x, y, -0.2],
              [0, 0, 1],
            ),
            label: "screw hole",
          });
        }
      }
    }
  }
  return cutAllSafe(body, tools, diagnostics);
}

function fuseSafe(
  body: Shape3D,
  add: Shape3D,
  diagnostics: InsertSolidResult["diagnostics"],
  label: string,
): Shape3D {
  try {
    return asSolid(body.fuse(add));
  } catch (error) {
    diagnostics.push({
      message:
        error instanceof Error
          ? `Skipped ${label}: ${error.message}`
          : `Skipped ${label}`,
      severity: "error",
    });
    return body;
  }
}

/**
 * Extrude the 45° label-ledge profile along the chosen wall.
 *
 * Do not use replicad's `"XZ"` plane here: its normal is −Y (so a numeric
 * origin lands at −along) and sketch V maps to −Z, which throws east/west
 * ledges outside the bin. Use `"ZX"` instead (origin along +Y, sketch (Z,X)).
 */
function labelLedgeSolid(ledge: LabelLedgeSpec): Shape3D {
  const length = Math.max(0.4, ledge.along1 - ledge.along0);
  if (ledge.side === "south" || ledge.side === "north") {
    const yWall = ledge.wallPos;
    const yTip = ledge.tipPos;
    const pen = draw([yWall, ledge.zTop]);
    pen.lineTo([yTip, ledge.zTop]);
    pen.lineTo([yTip, ledge.zFlatBottom]);
    pen.lineTo([yWall, ledge.zWedgeBottom]);
    return asSolid(
      pen
        .close()
        .sketchOnPlane("YZ", [ledge.along0, 0, 0])
        .extrude(length),
    );
  }
  const xWall = ledge.wallPos;
  const xTip = ledge.tipPos;
  // ZX: sketch (u,v) = (Z, X), extrude along +Y from y = along0.
  const pen = draw([ledge.zTop, xWall]);
  pen.lineTo([ledge.zTop, xTip]);
  pen.lineTo([ledge.zFlatBottom, xTip]);
  pen.lineTo([ledge.zWedgeBottom, xWall]);
  return asSolid(
    pen
      .close()
      .sketchOnPlane("ZX", [0, ledge.along0, 0])
      .extrude(length),
  );
}

function fingerScoopFillet(scoop: FingerScoopSpec): Shape3D {
  const R = Math.max(0.6, scoop.radiusMm);
  const length = Math.max(0.4, scoop.along1 - scoop.along0);
  // Slight overlap into the existing floor/wall so the fuse boolean lands cleanly.
  const eps = 0.08;
  const yWall = scoop.wallPos;
  const zFloor = scoop.floorZ;
  const into = scoop.intoSign;
  const arcFloor = yWall + into * R;
  const arcWallZ = zFloor + R;
  const arcMidY = yWall + into * R * (1 - Math.SQRT1_2);
  const arcMidZ = zFloor + R * (1 - Math.SQRT1_2);
  const ySolid = yWall - into * eps;

  if (scoop.side === "south" || scoop.side === "north") {
    // Extrude the corner fillet fill along the wall (same pattern as label ledges).
    const pen = draw([ySolid, zFloor - eps]);
    pen.lineTo([arcFloor, zFloor - eps]);
    pen.lineTo([arcFloor, zFloor]);
    pen.threePointsArcTo([yWall, arcWallZ], [arcMidY, arcMidZ]);
    pen.lineTo([ySolid, arcWallZ]);
    return asSolid(
      pen
        .close()
        .sketchOnPlane("YZ", [scoop.along0, 0, 0])
        .extrude(length),
    );
  }

  const xWall = scoop.wallPos;
  const arcFloorX = xWall + into * R;
  const arcMidX = xWall + into * R * (1 - Math.SQRT1_2);
  const xSolid = xWall - into * eps;
  const pen = draw([zFloor - eps, xSolid]);
  pen.lineTo([zFloor - eps, arcFloorX]);
  pen.lineTo([zFloor, arcFloorX]);
  pen.threePointsArcTo([arcWallZ, xWall], [arcMidZ, arcMidX]);
  pen.lineTo([arcWallZ, xSolid]);
  return asSolid(
    pen
      .close()
      .sketchOnPlane("ZX", [0, scoop.along0, 0])
      .extrude(length),
  );
}

function fuseFingerScoops(
  body: Shape3D,
  params: InsertMeshParams,
  stack: ReturnType<typeof binFloorStack>,
  diagnostics: InsertSolidResult["diagnostics"],
): Shape3D {
  let next = body;
  for (const [index, scoop] of fingerScoopSpecs(params, stack).entries()) {
    next = fuseSafe(
      next,
      fingerScoopFillet(scoop),
      diagnostics,
      `finger scoop ${index + 1}`,
    );
  }
  return next;
}

function fuseLabelLedges(
  body: Shape3D,
  params: InsertMeshParams,
  stack: ReturnType<typeof binFloorStack>,
  diagnostics: InsertSolidResult["diagnostics"],
): Shape3D {
  let next = body;
  for (const [index, ledge] of labelLedgeSpecs(params, stack).entries()) {
    try {
      let solid = labelLedgeSolid(ledge);
      if (ledge.plateSlot) {
        const slot = ledge.plateSlot;
        const along = Math.max(0.4, slot.along1 - slot.along0);
        const depth = Math.max(0.4, Math.abs(slot.tipPos - slot.wallPos));
        const height = Math.max(0.4, ledge.zTop - slot.zBottom + 0.2);
        if (ledge.side === "south" || ledge.side === "north") {
          const cy = (slot.wallPos + slot.tipPos) / 2;
          const cx = (slot.along0 + slot.along1) / 2;
          const cutter = asSolid(
            drawRoundedRectangle(along, depth, slot.cornerRadiusMm)
              .translate(cx, cy)
              .sketchOnPlane("XY", slot.zBottom)
              .extrude(height),
          );
          solid = asSolid(solid.cut(cutter));
        } else {
          const cx = (slot.wallPos + slot.tipPos) / 2;
          const cy = (slot.along0 + slot.along1) / 2;
          const cutter = asSolid(
            drawRoundedRectangle(depth, along, slot.cornerRadiusMm)
              .translate(cx, cy)
              .sketchOnPlane("XY", slot.zBottom)
              .extrude(height),
          );
          solid = asSolid(solid.cut(cutter));
        }
      }
      next = fuseSafe(
        next,
        solid,
        diagnostics,
        `label ledge ${index + 1}`,
      );
    } catch (error) {
      diagnostics.push({
        message:
          error instanceof Error
            ? `Skipped label ledge ${index + 1}: ${error.message}`
            : `Skipped label ledge ${index + 1}`,
        severity: "error",
      });
    }
  }
  return next;
}

async function fuseTopTextLabels(
  body: Shape3D,
  params: InsertMeshParams,
  cavityTopZ: number,
  diagnostics: InsertSolidResult["diagnostics"],
): Promise<Shape3D> {
  const labels = params.topLabels ?? [];
  if (labels.length === 0) {
    return body;
  }
  let next = body;
  try {
    // Warm glyph metrics so rings match the layout font.
    await ensureTopTextFont();
  } catch (error) {
    diagnostics.push({
      message:
        error instanceof Error
          ? `Skipped top text (font): ${error.message}`
          : "Skipped top text (font)",
      severity: "warning",
    });
  }
  for (const label of labels) {
    const contours =
      label.glyphContours.length > 0
        ? label.glyphContours
        : [{ outer: label.bounds, holes: [] as typeof label.bounds[] }];
    for (const contour of contours) {
      if (contour.outer.length < 3) {
        continue;
      }
      try {
        const outer = contour.outer.map((p) =>
          applyTransform2D(p, label.transform),
        );
        const holes = contour.holes
          .filter((h) => h.length >= 3)
          .map((h) => h.map((p) => applyTransform2D(p, label.transform)));
        const emboss = embossContour(outer, holes, cavityTopZ);
        next = fuseSafe(next, emboss, diagnostics, `top text "${label.content}"`);
      } catch (error) {
        diagnostics.push({
          message:
            error instanceof Error
              ? `Skipped top text "${label.content}": ${error.message}`
              : `Skipped top text "${label.content}"`,
          severity: "warning",
        });
      }
    }
  }
  return next;
}

export async function buildInsertSolid(
  params: InsertMeshParams,
  options?: BuildInsertSolidOptions,
): Promise<InsertSolidResult> {
  const diagnostics: InsertSolidResult["diagnostics"] = [];
  const stack = binFloorStack(params);
  const { cavityTopZ, floorMin, scoopFloorZ, widthMm, depthMm, radius } = stack;
  const lipDesign = params.lipDesign ?? "none";
  const lipSides = params.lipSides ?? ALL_LIP_SIDES;
  const deepestFloor =
    stack.binStyle === "lightweight" ? scoopFloorZ : floorMin;
  const maxDepth = Math.max(0.4, cavityTopZ - deepestFloor);
  const hasTopText = (params.topLabels?.length ?? 0) > 0;
  const lipBaseZ = cavityTopZ + (hasTopText ? TOP_TEXT_EXTRUDE_MM : 0);
  let body = trayBody(params, cavityTopZ);

  if (lipDesign === "default" && hasAnyLipSide(lipSides)) {
    try {
      const lipSideMask = hasAllLipSides(lipSides) ? undefined : lipSides;
      if (lipBaseZ > cavityTopZ + 1e-6) {
        body = fuseSafe(
          body,
          rimRaiseCollar(
            widthMm,
            depthMm,
            radius,
            stack.wallThicknessMm,
            cavityTopZ,
            lipBaseZ,
            lipSideMask,
          ),
          diagnostics,
          "rim raise for top text",
        );
      }
      body = asSolid(
        body.fuse(
          binIsFullRectangle(params)
            ? stackingLipSolid(widthMm, depthMm, radius, lipBaseZ, lipSideMask)
            : stackingLipFromRing(
                binOuterRing(params, widthMm, depthMm, radius),
                lipBaseZ,
              ),
        ),
      );
      body = cutDisabledLipSides(
        body,
        widthMm,
        depthMm,
        lipBaseZ,
        lipSides,
        diagnostics,
      );
    } catch (error) {
      diagnostics.push({
        message:
          error instanceof Error
            ? `Skipped stacking lip: ${error.message}`
            : "Skipped stacking lip",
        severity: "error",
      });
    }
  }

  body = await fuseTopTextLabels(body, params, cavityTopZ, diagnostics);

  body = cutMagnetAndScrewHoles(body, params, diagnostics);

  // Mesh cutouts skip the default open tray, but still cut any explicit
  // layout pockets (silhouette prisms from Orient/Layout).
  for (const [index, pocket] of (params.pockets ?? []).entries()) {
    if (pocket.points.length >= 3) {
      continue;
    }
    diagnostics.push({
      message:
        pocket.role === "fingerNotch"
          ? `Invalid finger notch ${index + 1}: outline needs at least 3 points`
          : `Invalid pocket ${index + 1}: outline needs at least 3 points`,
      severity: "error",
    });
  }
  const pockets =
    params.suppressOpenBinCavity === true
      ? (params.pockets ?? []).filter((p) => p.points.length >= 3)
      : pocketsWithOpenBinCavity(params).filter((p) => p.points.length >= 3);
  const layoutPockets = pockets.filter((p) => p.role !== "fingerNotch");
  const notchPockets = pockets.filter((p) => p.role === "fingerNotch");

  for (const [index, pocket] of layoutPockets.entries()) {
    const depth = Math.min(Math.max(pocket.depthMm, 0.4), maxDepth);
    try {
      body = cutSafe(
        body,
        prismFromRing(pocket.points, cavityTopZ + 1, depth + 1),
        diagnostics,
        `pocket ${index + 1}`,
      );
    } catch (error) {
      diagnostics.push({
        message:
          error instanceof Error
            ? `Invalid pocket ${index + 1}: ${error.message}`
            : "Invalid pocket outline",
        severity: "error",
      });
    }
  }

  for (const [index, scoop] of (
    params.suppressOpenBinCavity === true
      ? []
      : lightweightScoopSpecs(params, stack)
  ).entries()) {
    try {
      body = cutSafe(
        body,
        chamferScoopCutter(scoop),
        diagnostics,
        `lightweight scoop ${index + 1}`,
      );
    } catch (error) {
      diagnostics.push({
        message:
          error instanceof Error
            ? `Skipped lightweight scoop ${index + 1}: ${error.message}`
            : `Skipped lightweight scoop ${index + 1}`,
        severity: "error",
      });
    }
  }

  for (const [index, notch] of notchPockets.entries()) {
    const slot = notch.slot;
    if (!slot) {
      diagnostics.push({
        message: `Finger notch ${index + 1} is missing a slot pose`,
        severity: "error",
      });
      continue;
    }
    const depth = Math.min(Math.max(notch.depthMm, 0.4), maxDepth);
    try {
      body = cutSafe(
        body,
        notchCutter(slot, depth, cavityTopZ),
        diagnostics,
        `finger notch ${index + 1}`,
      );
    } catch (error) {
      diagnostics.push({
        message:
          error instanceof Error
            ? `Invalid finger notch ${index + 1}: ${error.message}`
            : "Invalid finger notch",
        severity: "error",
      });
    }
  }

  for (const [index, cutter] of (params.meshCutters ?? []).entries()) {
    try {
      body = cutSafe(
        body,
        cutter,
        diagnostics,
        `mesh cavity ${index + 1}`,
      );
    } catch (error) {
      diagnostics.push({
        message:
          error instanceof Error
            ? `Mesh cavity ${index + 1} failed: ${error.message}`
            : `Mesh cavity ${index + 1} failed`,
        severity: "error",
      });
    }
  }

  if (params.fingerScoop === true) {
    body = fuseFingerScoops(body, params, stack, diagnostics);
  }

  if (params.labelSlot === true) {
    body = fuseLabelLedges(body, params, stack, diagnostics);
  }

  const emptyMesh = {
    positions: new Float32Array(),
    normals: new Float32Array(),
    indices: new Uint32Array(),
  };
  if (options?.skipMeshAndStep) {
    return {
      mesh: emptyMesh,
      step: new Uint8Array(),
      body,
      diagnostics,
    };
  }

  return {
    mesh: options?.skipMesh ? emptyMesh : tessellateShape(body),
    step:
      options?.skipStep === true
        ? new Uint8Array()
        : await stepBytesFromShape(body),
    body,
    diagnostics,
  };
}
