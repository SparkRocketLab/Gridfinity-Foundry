import type { BinFrontSide, Transform2D, Vec2 } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  cellCenterMm,
  fingerNotchPoints,
  footprintMm,
  magnetCentersInCell,
  stackingLipProfileLevelsMm,
} from "@gridfinity-studio/gridfinity";
import {
  draw,
  drawRoundedRectangle,
  makeCylinder,
  makeSphere,
  type Shape3D,
} from "replicad";
import type { BuiltMesh } from "../baseplate/meshBuilder.js";
import { rectRingWithCornerRadii } from "../baseplate/meshBuilder.js";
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
  labelSlotBox,
  liteUndersideTopZ,
  pocketsWithOpenBinCavity,
} from "./openBinCavity.js";

export type InsertSolidResult = {
  mesh: BuiltMesh;
  step: Uint8Array;
  diagnostics: Array<{ message: string; severity: "error" | "warning" }>;
};

function uniqueRing(points: Vec2[]): Vec2[] {
  const ring: Vec2[] = [];
  for (const p of points) {
    const last = ring[ring.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 1e-6) {
      continue;
    }
    ring.push(p);
  }
  if (ring.length > 1) {
    const first = ring[0]!;
    const last = ring[ring.length - 1]!;
    if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-6) {
      ring.pop();
    }
  }
  return ring;
}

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
  if (hasAllLipSides(lipSides)) {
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
      severity: "warning",
    });
    return body;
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
  let next = body;
  for (let col = 0; col < params.unitsX; col += 1) {
    for (let row = 0; row < params.unitsY; row += 1) {
      const c = cellCenterMm(col, row, params.profile);
      const cx = c.x - GRIDFINITY.binClearanceMm / 2;
      const cy = c.y - GRIDFINITY.binClearanceMm / 2;
      for (const m of magnetCentersInCell(params.profile)) {
        const x = cx + m.x;
        const y = cy + m.y;
        if (magnets) {
          next = cutSafe(
            next,
            makeCylinder(
              magnetR,
              params.profile.magnetDepthMm + 0.4,
              [x, y, -0.2],
              [0, 0, 1],
            ),
            diagnostics,
            "magnet hole",
          );
          if (screws) {
            next = cutSafe(
              next,
              makeCylinder(
                screwR,
                GRIDFINITY.baseThicknessMm + 0.6,
                [x, y, -0.2],
                [0, 0, 1],
              ),
              diagnostics,
              "screw hole",
            );
          }
        } else if (screws) {
          next = cutSafe(
            next,
            makeCylinder(
              screwR,
              GRIDFINITY.baseThicknessMm + 0.6,
              [x, y, -0.2],
              [0, 0, 1],
            ),
            diagnostics,
            "screw hole",
          );
        }
      }
    }
  }
  return next;
}

function cutLabelSlot(
  body: Shape3D,
  widthMm: number,
  depthMm: number,
  cavityTopZ: number,
  frontSide: BinFrontSide,
  diagnostics: InsertSolidResult["diagnostics"],
): Shape3D {
  const box = labelSlotBox(widthMm, depthMm, cavityTopZ, frontSide);
  const w = Math.max(0.4, box.maxX - box.minX);
  const d = Math.max(0.4, box.maxY - box.minY);
  const h = Math.max(0.4, box.maxZ - box.minZ);
  const cutter = asSolid(
    drawRoundedRectangle(w, d, 0.2)
      .translate((box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2)
      .sketchOnPlane("XY", box.minZ)
      .extrude(h),
  );
  return cutSafe(body, cutter, diagnostics, "label slot");
}

/** Scoop material from under each Gridfinity cup, leaving a thin floor shell. */
function cutLightweightUnderside(
  body: Shape3D,
  params: InsertMeshParams,
  stack: ReturnType<typeof binFloorStack>,
  diagnostics: InsertSolidResult["diagnostics"],
): Shape3D {
  const topZ = liteUndersideTopZ(stack.floorMin);
  if (topZ <= 0.5) {
    return body;
  }
  const pitch = params.profile.gridSizeMm;
  const cupTop = pitch - GRIDFINITY.binClearanceMm;
  const keep = params.magnets
    ? Math.max(stack.wallThicknessMm, GRIDFINITY.cornerPadSizeMm * 0.45)
    : Math.max(stack.wallThicknessMm, 1.2);
  const scoopSize = Math.max(8, cupTop - 2 * keep);
  const scoopR = Math.max(0.6, GRIDFINITY.socketCornerRadiusMm - keep);
  let next = body;
  for (let col = 0; col < params.unitsX; col += 1) {
    for (let row = 0; row < params.unitsY; row += 1) {
      const c = cellCenterMm(col, row, params.profile);
      const cx = c.x - GRIDFINITY.binClearanceMm / 2;
      const cy = c.y - GRIDFINITY.binClearanceMm / 2;
      const cutter = asSolid(
        drawRoundedRectangle(scoopSize, scoopSize, scoopR)
          .translate(cx, cy)
          .sketchOnPlane("XY", -0.2)
          .extrude(topZ + 0.4),
      );
      next = cutSafe(next, cutter, diagnostics, "lightweight scoop");
    }
  }
  return next;
}

export async function buildInsertSolid(
  params: InsertMeshParams,
): Promise<InsertSolidResult> {
  const diagnostics: InsertSolidResult["diagnostics"] = [];
  const stack = binFloorStack(params);
  const { cavityTopZ, floorMin, widthMm, depthMm, radius } = stack;
  const lipDesign = params.lipDesign ?? "none";
  const lipSides = params.lipSides ?? ALL_LIP_SIDES;
  const maxDepth = Math.max(0.4, cavityTopZ - floorMin);
  let body = trayBody(params, cavityTopZ);

  if (lipDesign === "default" && hasAnyLipSide(lipSides)) {
    try {
      const lipSideMask = hasAllLipSides(lipSides) ? undefined : lipSides;
      body = asSolid(
        body.fuse(
          stackingLipSolid(widthMm, depthMm, radius, cavityTopZ, lipSideMask),
        ),
      );
      body = cutDisabledLipSides(
        body,
        widthMm,
        depthMm,
        cavityTopZ,
        lipSides,
        diagnostics,
      );
    } catch (error) {
      diagnostics.push({
        message:
          error instanceof Error
            ? `Skipped stacking lip: ${error.message}`
            : "Skipped stacking lip",
        severity: "warning",
      });
    }
  }

  body = cutMagnetAndScrewHoles(body, params, diagnostics);

  if (stack.binStyle === "lightweight" && params.tray) {
    body = cutLightweightUnderside(body, params, stack, diagnostics);
  }

  const pockets = pocketsWithOpenBinCavity(params).filter(
    (p) => p.points.length >= 3,
  );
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
        severity: "warning",
      });
    }
  }

  for (const [index, notch] of notchPockets.entries()) {
    const slot = notch.slot;
    if (!slot) {
      diagnostics.push({
        message: `Finger notch ${index + 1} is missing a slot pose`,
        severity: "warning",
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
        severity: "warning",
      });
    }
  }

  if (params.labelSlot === true) {
    body = cutLabelSlot(
      body,
      widthMm,
      depthMm,
      cavityTopZ,
      params.frontSide ?? "south",
      diagnostics,
    );
  }

  return {
    mesh: tessellateShape(body),
    step: await stepBytesFromShape(body),
    diagnostics,
  };
}
