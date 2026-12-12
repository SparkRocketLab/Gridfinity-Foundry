import type { GridfinityProfile } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  PEANUT,
  peanutMaleCenterSpacingMm,
  peanutMaleLobeRadiusMm,
  peanutMaleWaistWidthMm,
  baseplateOuterSizeMm,
  cornerPadHeightMm,
  normalizeSpacers,
  peanutSlotHasInteriorBacking,
  peanutSlotsForSegment,
  type PeanutSlotSite,
} from "@gridfinity-studio/gridfinity";
import {
  draw,
  drawCircle,
  drawRoundedRectangle,
  makeCompound,
  makeCylinder,
  type Shape3D,
} from "replicad";
import type { BuiltMesh } from "./meshBuilder.js";
import {
  socketLevels,
  socketPocketRing,
  ultralightPocketRing,
  type BaseplateMeshParams,
} from "./buildBaseplateMesh.js";
import { halfPeanutNotch, peanutOutline } from "./peanut.js";
import { asSolid } from "../opencascade/solid.js";
import { stepBytesFromShape, tessellateShape } from "../insert/tessellate.js";
import { baseplateCellOrigins, baseplatePadOrigins } from "./pattern.js";

export type BaseplateSolidResult = {
  mesh?: BuiltMesh;
  step?: Uint8Array;
  diagnostics: Array<{ message: string; severity: "error" | "warning" }>;
};

export type BaseplateSolidOptions = {
  mesh?: boolean;
  step?: boolean;
};

function placedAt(shape: Shape3D, x: number, y: number): Shape3D {
  return asSolid(shape.clone().translate(x, y, 0));
}

type SketchLike = {
  loftWith?: (other: unknown, cfg: { ruled: boolean }) => unknown;
  extrude: (height: number) => unknown;
};

function uniqueRing(
  points: Array<{ x: number; y: number }>,
): Array<{ x: number; y: number }> {
  const ring: Array<{ x: number; y: number }> = [];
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

function sketchRoundedRect(
  cx: number,
  cy: number,
  size: number,
  radius: number,
  z: number,
): SketchLike {
  const r = Math.min(Math.max(radius, 0.1), size / 2 - 0.01);
  return drawRoundedRectangle(size, size, r)
    .translate(cx, cy)
    .sketchOnPlane("XY", z) as SketchLike;
}

function sketchPolygon(
  points: Array<{ x: number; y: number }>,
  z: number,
): SketchLike {
  const ring = uniqueRing(points);
  const first = ring[0];
  if (!first || ring.length < 3) {
    throw new Error("Sketch needs at least 3 points");
  }
  const pen = draw([first.x, first.y]);
  for (let i = 1; i < ring.length; i += 1) {
    const p = ring[i]!;
    pen.lineTo([p.x, p.y]);
  }
  return pen.close().sketchOnPlane("XY", z) as SketchLike;
}

function loftSketches(sketches: SketchLike[]): Shape3D {
  const first = sketches[0];
  if (!first || typeof first.loftWith !== "function") {
    throw new Error("OpenCascade sketch does not support loft");
  }
  return asSolid(first.loftWith(sketches.slice(1), { ruled: true }));
}

function asTool(shapes: Shape3D[]): Shape3D {
  if (shapes.length === 0) {
    throw new Error("Boolean tool list is empty");
  }
  if (shapes.length === 1) {
    return shapes[0]!;
  }
  return asSolid(makeCompound(shapes));
}

function cutAll(body: Shape3D, tools: Shape3D[]): Shape3D {
  if (tools.length === 0) {
    return body;
  }
  try {
    return asSolid(body.cut(asTool(tools)));
  } catch {
    let next = body;
    for (const tool of tools) {
      next = asSolid(next.cut(tool));
    }
    return next;
  }
}

function fuseAll(body: Shape3D, tools: Shape3D[]): Shape3D {
  if (tools.length === 0) {
    return body;
  }
  try {
    return asSolid(body.fuse(asTool(tools)));
  } catch {
    let next = body;
    for (const tool of tools) {
      next = asSolid(next.fuse(tool));
    }
    return next;
  }
}

function socketCutter(
  pitch: number,
  levels: Array<{ z: number; insetMm: number }>,
  ultralight: boolean,
  throughLow: number,
  throughHigh: number,
  cx = 0,
  cy = 0,
  padSites: PeanutSlotSite[] = [],
): Shape3D {
  const first = levels[0]!;
  const last = levels[levels.length - 1]!;
  const sketchAt = (inset: number, z: number) => {
    if (padSites.length > 0) {
      return sketchPolygon(
        socketPocketRing(cx, cy, pitch, inset, z, ultralight, padSites),
        z,
      );
    }
    if (ultralight) {
      const mid = Math.min(inset, GRIDFINITY.ultralightWallMm / 2);
      const ring = ultralightPocketRing(cx, cy, pitch, inset, mid, z);
      return sketchPolygon(ring, z);
    }
    const size = Math.max(pitch - 2 * inset, pitch * 0.15);
    const radius = Math.max(GRIDFINITY.socketCornerRadiusMm - inset, 0.1);
    return sketchRoundedRect(cx, cy, size, radius, z);
  };
  const afterTaper = levels[1] ?? first;
  const afterClearance = levels[2] ?? last;
  return loftSketches([
    sketchAt(first.insetMm, throughLow),
    sketchAt(afterTaper.insetMm, afterTaper.z),
    sketchAt(afterClearance.insetMm, afterClearance.z),
    sketchAt(last.insetMm, throughHigh),
  ]);
}

function padSolid(padHeight: number): Shape3D {
  const padSize = GRIDFINITY.cornerPadSizeMm;
  const padRadius = Math.min(GRIDFINITY.cornerPadRadiusMm, padSize / 2 - 0.2);
  return asSolid(
    drawRoundedRectangle(padSize, padSize, padRadius)
      .sketchOnPlane("XY", 0)
      .extrude(padHeight),
  );
}

function padHoles(
  magnets: boolean,
  screws: boolean,
  profile: GridfinityProfile,
  padHeight: number,
): Shape3D[] {
  const screwRadius = GRIDFINITY.screwDiameterMm / 2;
  const magnetRadius = profile.magnetDiameterMm / 2;
  const floorZ = magnets ? GRIDFINITY.magnetFloorMm : 0;
  const holes: Shape3D[] = [];
  if (magnets) {
    holes.push(
      makeCylinder(
        magnetRadius,
        padHeight - floorZ + 0.4,
        [0, 0, floorZ],
        [0, 0, 1],
      ),
    );
    if (screws) {
      holes.push(
        makeCylinder(screwRadius, floorZ + 0.4, [0, 0, -0.2], [0, 0, 1]),
      );
    }
    return holes;
  }
  holes.push(
    makeCylinder(screwRadius, padHeight + 0.6, [0, 0, -0.2], [0, 0, 1]),
  );
  const countersink =
    screws && GRIDFINITY.screwCountersinkDiameterMm > GRIDFINITY.screwDiameterMm;
  const countersinkRadius = GRIDFINITY.screwCountersinkDiameterMm / 2;
  const countersinkDepth = countersink
    ? Math.min(countersinkRadius - screwRadius, padHeight * 0.75)
    : 0;
  if (countersink && countersinkDepth > 0) {
    const top = drawCircle(countersinkRadius).sketchOnPlane(
      "XY",
      padHeight + 0.2,
    ) as SketchLike;
    const mid = drawCircle(screwRadius).sketchOnPlane(
      "XY",
      padHeight - countersinkDepth,
    ) as SketchLike;
    if (typeof top.loftWith === "function") {
      holes.push(asSolid(top.loftWith(mid, { ruled: true })));
    }
  }
  return holes;
}

function peanutSlotCutter(site: PeanutSlotSite, heightMm: number): Shape3D {
  const pts = uniqueRing(halfPeanutNotch(site));
  const start = pts[0];
  const end = pts[pts.length - 1];
  if (!start || !end || pts.length < 3) {
    throw new Error("Peanut slot outline is too small");
  }
  const ox = Math.cos(site.outwardAngleRad);
  const oy = Math.sin(site.outwardAngleRad);
  const extend = 2;
  const ring = [
    { x: start.x + ox * extend, y: start.y + oy * extend },
    ...pts,
    { x: end.x + ox * extend, y: end.y + oy * extend },
  ];
  return asSolid(sketchPolygon(ring, -1).extrude(heightMm + 2));
}

export async function buildPeanutSolid(
  heightMm: number = PEANUT.heightMm,
): Promise<BaseplateSolidResult> {
  const outline = peanutOutline(
    0,
    0,
    0,
    peanutMaleLobeRadiusMm(),
    peanutMaleCenterSpacingMm(),
    18,
    peanutMaleWaistWidthMm(),
  );
  const body = asSolid(sketchPolygon(outline, 0).extrude(heightMm));
  return {
    mesh: tessellateShape(body),
    step: await stepBytesFromShape(body),
    diagnostics: [],
  };
}

export async function buildBaseplateSolid(
  params: BaseplateMeshParams,
  options?: BaseplateSolidOptions,
): Promise<BaseplateSolidResult> {
  const diagnostics: BaseplateSolidResult["diagnostics"] = [];
  const wantMesh = options?.mesh !== false;
  const wantStep = options?.step === true;
  const { columns, rows, profile } = params;
  if (columns < 1 || rows < 1) {
    throw new Error("Baseplate must be at least 1×1");
  }
  const magnets = params.magnets === true;
  const screws = params.screws === true;
  const ultralight = params.ultralight === true;
  const interconnects = params.interconnects === true;
  const padHeight = cornerPadHeightMm(magnets, screws, profile);
  const spacers = normalizeSpacers(params.spacers);
  const outer = baseplateOuterSizeMm(columns, rows, profile, spacers, {
    magnets,
    screws,
  });
  const pitch = profile.gridSizeMm;
  const topZ = outer.heightMm;
  const cornerRadius = Math.min(
    GRIDFINITY.socketCornerRadiusMm,
    outer.widthMm / 2,
    outer.depthMm / 2,
  );

  let body = asSolid(
    drawRoundedRectangle(outer.widthMm, outer.depthMm, cornerRadius)
      .translate(outer.widthMm / 2, outer.depthMm / 2)
      .sketchOnPlane("XY", 0)
      .extrude(topZ),
  );

  const levels = socketLevels(
    GRIDFINITY.socketHeightMm,
    GRIDFINITY.binClearanceMm,
  ).map((level) => ({
    ...level,
    z: level.z + padHeight,
  }));
  const cells = baseplateCellOrigins(columns, rows, profile, spacers);
  const slotSites = interconnects
    ? peanutSlotsForSegment(columns, rows, profile, spacers, cornerRadius)
    : [];
  const padSites = slotSites.filter(
    (site) =>
      !peanutSlotHasInteriorBacking(site, columns, rows, profile, spacers),
  );
  const socketProto = socketCutter(pitch, levels, ultralight, -0.4, topZ + 0.4);
  body = cutAll(
    body,
    cells.map((cell) => {
      const localPads = padSites.filter((site) => {
        const ox = Math.cos(site.outwardAngleRad);
        const oy = Math.sin(site.outwardAngleRad);
        const siteOut =
          (site.x - cell.x) * ox + (site.y - cell.y) * oy;
        return Math.abs(siteOut - pitch / 2) <= 1;
      });
      if (localPads.length === 0) {
        return placedAt(socketProto, cell.x, cell.y);
      }
      return socketCutter(
        pitch,
        levels,
        ultralight,
        -0.4,
        topZ + 0.4,
        cell.x,
        cell.y,
        localPads,
      );
    }),
  );

  // Pads sit inside the socket throat. Fuse them after the socket cut so the
  // through-pocket does not delete the magnet/screw islands.
  if (padHeight > 0) {
    const padSites = baseplatePadOrigins(cells, profile);
    if (padSites.length > 0) {
      let protoPad = padSolid(padHeight);
      try {
        const holes = padHoles(magnets, screws, profile, padHeight);
        if (holes.length > 0) {
          protoPad = cutAll(protoPad, holes);
        }
      } catch (error) {
        diagnostics.push({
          message:
            error instanceof Error
              ? `Invalid pad hole: ${error.message}`
              : "Invalid pad hole",
          severity: "warning",
        });
      }
      body = fuseAll(
        body,
        padSites.map((site) => placedAt(protoPad, site.x, site.y)),
      );
    }
  }

  if (slotSites.length > 0) {
    body = cutAll(
      body,
      slotSites.map((site) => peanutSlotCutter(site, topZ)),
    );
  }

  return {
    mesh: wantMesh ? tessellateShape(body) : undefined,
    step: wantStep ? await stepBytesFromShape(body) : undefined,
    diagnostics,
  };
}
