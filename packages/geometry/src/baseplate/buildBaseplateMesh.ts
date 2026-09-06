import type { GridfinityProfile } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  baseplateOuterSizeMm,
  cellCenterMm,
  cornerPadHeightMm,
  magnetCentersInCell,
  normalizeSpacers,
  peanutSlotsForSegment,
} from "@gridfinity-studio/gridfinity";
import earcut from "earcut";
import {
  MeshBuilder,
  roundedRectRing,
  type BuiltMesh,
  type Vec3,
} from "./meshBuilder.js";
import { notchPerimeter, type Pt2 } from "./peanut.js";

export type BaseplateMeshParams = {
  columns: number;
  rows: number;
  profile: GridfinityProfile;
  magnets?: boolean;
  screws?: boolean;
  /** Thin mid-span walls; corner socket geometry stays full. */
  ultralight?: boolean;
  /** Peanut receptacles on edge grid intersections. */
  interconnects?: boolean;
  spacers?: {
    westMm?: number;
    eastMm?: number;
    southMm?: number;
    northMm?: number;
  };
};

type ProfileLevel = {
  z: number;
  insetMm: number;
};

/**
 * Lite baseplate socket profile (Z up from plate bottom).
 *
 * Common quick-print style: no lower 45° taper.
 *   top opening → short vertical clearance → 45° upper taper
 *   → vertical wall all the way to the open bottom.
 *
 * Top openings leave bin-clearance webs between neighboring cells so the
 * top-face polygon holes never share edges (earcut breaks on touching holes).
 */
export function socketLevels(
  topZ: number = GRIDFINITY.socketHeightMm,
  clearanceMm: number = GRIDFINITY.binClearanceMm,
): ProfileLevel[] {
  const { socketBigTaperMm } = GRIDFINITY;
  const halfClear = clearanceMm / 2;
  /** Inset from the 42 mm cell edge; also the half-gap between adjacent sockets. */
  const insetTop = halfClear;
  /** After the upper 45° taper (run = socketBigTaperMm). */
  const insetWall = socketBigTaperMm + halfClear;

  const zTop = topZ;
  const zAfterClearance = topZ - halfClear;
  const zAfterBigTaper = topZ - socketBigTaperMm;
  const zBottom = 0;

  return [
    { z: zBottom, insetMm: insetWall },
    { z: zAfterBigTaper, insetMm: insetWall },
    { z: zAfterClearance, insetMm: insetTop },
    { z: zTop, insetMm: insetTop },
  ];
}

function pocketRing(
  cx: number,
  cy: number,
  pitch: number,
  inset: number,
  z: number,
): Vec3[] {
  const size = Math.max(pitch - 2 * inset, pitch * 0.15);
  const radius = Math.max(GRIDFINITY.socketCornerRadiusMm - inset, 0.1);
  return roundedRectRing(cx, cy, size, size, Math.min(radius, size / 2 - 0.01), z, 5);
}

/**
 * Ultralight socket outline: full-thickness corners, thinned mid-span walls.
 * The thin cutout is the middle 30% of each side; both ends use the same
 * straight bevel into full corner thickness.
 * Topology is fixed so consecutive profile levels loft cleanly.
 */
export function ultralightPocketRing(
  cx: number,
  cy: number,
  pitch: number,
  cornerInset: number,
  midInset: number,
  z: number,
  segmentsPerCorner = 5,
  filletSegments = 4,
  thinSegments = 4,
  shoulderSegments = 2,
): Vec3[] {
  const half = pitch / 2;
  const cInset = Math.max(cornerInset, 0);
  const mInset = Math.min(Math.max(midInset, 0), cInset);
  const hc = Math.max(half - cInset, pitch * 0.08);
  const hm = Math.max(half - mInset, hc);
  const r = Math.min(
    Math.max(GRIDFINITY.socketCornerRadiusMm - cInset, 0.1),
    hc - 0.05,
  );
  const thinFrac = 0.3;

  const points: Vec3[] = [];

  // Same corner order as roundedRectRing: NE → NW → SW → SE (CCW).
  const corners: Array<{
    ox: number;
    oy: number;
    start: number;
    sideOutX: number;
    sideOutY: number;
    span: number;
  }> = [
    {
      ox: hc - r,
      oy: hc - r,
      start: 0,
      sideOutX: 0,
      sideOutY: 1,
      span: 2 * (hc - r),
    },
    {
      ox: -(hc - r),
      oy: hc - r,
      start: Math.PI / 2,
      sideOutX: -1,
      sideOutY: 0,
      span: 2 * (hc - r),
    },
    {
      ox: -(hc - r),
      oy: -(hc - r),
      start: Math.PI,
      sideOutX: 0,
      sideOutY: -1,
      span: 2 * (hc - r),
    },
    {
      ox: hc - r,
      oy: -(hc - r),
      start: (3 * Math.PI) / 2,
      sideOutX: 1,
      sideOutY: 0,
      span: 2 * (hc - r),
    },
  ];

  const bump = hm - hc;

  const pushLocal = (
    startX: number,
    startY: number,
    tx: number,
    ty: number,
    nx: number,
    ny: number,
    along: number,
    out: number,
  ) => {
    points.push({
      x: startX + tx * along + nx * out,
      y: startY + ty * along + ny * out,
      z,
    });
  };

  for (const corner of corners) {
    for (let s = 0; s <= segmentsPerCorner; s += 1) {
      const t = corner.start + (s / segmentsPerCorner) * (Math.PI / 2);
      points.push({
        x: cx + corner.ox + r * Math.cos(t),
        y: cy + corner.oy + r * Math.sin(t),
        z,
      });
    }

    const tx = -corner.sideOutY;
    const ty = corner.sideOutX;
    const nx = corner.sideOutX;
    const ny = corner.sideOutY;
    const startX = cx + corner.ox + r * Math.cos(corner.start + Math.PI / 2);
    const startY = cy + corner.oy + r * Math.sin(corner.start + Math.PI / 2);
    const span = corner.span;
    const thinTarget = span * thinFrac;
    let filletR = bump > 1e-6 ? bump : 0;
    let shoulder = (span - thinTarget) / 2;
    if (filletR > 0 && shoulder < filletR + 0.05) {
      shoulder = filletR + 0.05;
    }
    let thinLen = span - 2 * shoulder;
    if (thinLen < span * 0.1) {
      thinLen = span * 0.1;
      shoulder = (span - thinLen) / 2;
      filletR = Math.min(filletR, Math.max(shoulder - 0.05, 0));
    }

    const midPointCount =
      shoulderSegments * 2 + (filletSegments + 1) * 2 + thinSegments;

    // Fixed point count even when bump is 0 (top profile) so lofts stay aligned.
    if (filletR < 1e-4) {
      for (let i = 1; i <= midPointCount; i += 1) {
        pushLocal(startX, startY, tx, ty, nx, ny, (span * i) / (midPointCount + 1), 0);
      }
      continue;
    }

    const a0 = shoulder; // thin starts (along)
    const a1 = shoulder + thinLen; // thin ends

    // Shoulder before entry bevel (exclude along=0; corner already emitted).
    for (let i = 1; i <= shoulderSegments; i += 1) {
      const along = ((a0 - filletR) * i) / (shoulderSegments + 1);
      pushLocal(startX, startY, tx, ty, nx, ny, along, 0);
    }

    // Entry bevel: straight chamfer (full → thin). Same on every side.
    for (let i = 0; i <= filletSegments; i += 1) {
      const t = i / filletSegments;
      pushLocal(
        startX,
        startY,
        tx,
        ty,
        nx,
        ny,
        a0 - filletR + filletR * t,
        bump * t,
      );
    }

    // Thin plateau at full step depth.
    for (let i = 1; i <= thinSegments; i += 1) {
      const along = a0 + (thinLen * i) / (thinSegments + 1);
      pushLocal(startX, startY, tx, ty, nx, ny, along, bump);
    }

    // Exit bevel: matching straight chamfer (thin → full).
    for (let i = 0; i <= filletSegments; i += 1) {
      const t = i / filletSegments;
      pushLocal(
        startX,
        startY,
        tx,
        ty,
        nx,
        ny,
        a1 + filletR * t,
        bump * (1 - t),
      );
    }

    // Shoulder after exit bevel (exclude along=span; next corner owns it).
    for (let i = 1; i <= shoulderSegments; i += 1) {
      const along =
        a1 +
        filletR +
        ((span - (a1 + filletR)) * i) / (shoulderSegments + 1);
      pushLocal(startX, startY, tx, ty, nx, ny, along, 0);
    }
  }

  return points;
}

function socketPocketRing(
  cx: number,
  cy: number,
  pitch: number,
  inset: number,
  z: number,
  ultralight: boolean,
): Vec3[] {
  if (!ultralight) {
    return pocketRing(cx, cy, pitch, inset, z);
  }
  const midInset = Math.min(inset, GRIDFINITY.ultralightWallMm / 2);
  return ultralightPocketRing(cx, cy, pitch, inset, midInset, z);
}

function addPolygonFace(
  mb: MeshBuilder,
  outerRing: Array<{ x: number; y: number }>,
  z: number,
  holes: Array<Array<{ x: number; y: number }>>,
  upward: boolean,
): void {
  if (outerRing.length < 3) {
    return;
  }

  const flat: number[] = [];
  for (const p of outerRing) {
    flat.push(p.x, p.y);
  }
  const holeIndices: number[] = [];

  for (const ring of holes) {
    holeIndices.push(flat.length / 2);
    for (let i = ring.length - 1; i >= 0; i -= 1) {
      const p = ring[i]!;
      flat.push(p.x, p.y);
    }
  }

  const indices = earcut(
    flat,
    holeIndices.length > 0 ? holeIndices : undefined,
    2,
  );
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i]!;
    const ib = indices[i + 1]!;
    const ic = indices[i + 2]!;
    const a = { x: flat[ia * 2]!, y: flat[ia * 2 + 1]!, z };
    const b = { x: flat[ib * 2]!, y: flat[ib * 2 + 1]!, z };
    const c = { x: flat[ic * 2]!, y: flat[ic * 2 + 1]!, z };
    if (upward) {
      mb.addTriangle(a, b, c);
    } else {
      mb.addTriangle(a, c, b);
    }
  }
}

function addVerticalWalls(
  mb: MeshBuilder,
  ring: Array<{ x: number; y: number }>,
  z0: number,
  z1: number,
  outward: boolean,
): void {
  for (let i = 0; i < ring.length; i += 1) {
    const j = (i + 1) % ring.length;
    const a = ring[i]!;
    const b = ring[j]!;
    const a0 = { x: a.x, y: a.y, z: z0 };
    const b0 = { x: b.x, y: b.y, z: z0 };
    const b1 = { x: b.x, y: b.y, z: z1 };
    const a1 = { x: a.x, y: a.y, z: z1 };
    if (outward) {
      mb.addQuad(a0, b0, b1, a1);
    } else {
      mb.addQuad(a0, a1, b1, b0);
    }
  }
}

function circleRing(
  cx: number,
  cy: number,
  radius: number,
  z: number,
  segments = 20,
): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i < segments; i += 1) {
    const t = (i / segments) * Math.PI * 2;
    pts.push({
      x: cx + radius * Math.cos(t),
      y: cy + radius * Math.sin(t),
      z,
    });
  }
  return pts;
}

function addDiskFace(
  mb: MeshBuilder,
  cx: number,
  cy: number,
  radius: number,
  z: number,
  upward: boolean,
  segments = 20,
): void {
  const ring = circleRing(cx, cy, radius, z, segments);
  const center = { x: cx, y: cy, z };
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    if (upward) {
      mb.addTriangle(center, a, b);
    } else {
      mb.addTriangle(center, b, a);
    }
  }
}

/**
 * Local corner pad for magnet / M3 screw holes (Gridfinity: four per cell).
 * Keeps the rest of the cell open-bottom — only these squares are filled.
 * Magnet pockets have a thin floor; screw-only pads are through-holes with a
 * 90° countersink. Magnets + screws: magnet pocket with an M3 hole through the floor.
 */
function addCornerHolePad(
  mb: MeshBuilder,
  cx: number,
  cy: number,
  magnets: boolean,
  screws: boolean,
  profile: GridfinityProfile,
  padHeight: number,
): void {
  const padSize = GRIDFINITY.cornerPadSizeMm;
  const padRadius = Math.min(
    GRIDFINITY.cornerPadRadiusMm,
    padSize / 2 - 0.2,
  );
  const screwRadius = GRIDFINITY.screwDiameterMm / 2;
  const magnetRadius = profile.magnetDiameterMm / 2;
  const floorZ = magnets ? GRIDFINITY.magnetFloorMm : 0;

  const outer = roundedRectRing(
    cx,
    cy,
    padSize,
    padSize,
    padRadius,
    0,
    6,
  ).map(({ x, y }) => ({ x, y }));

  addVerticalWalls(mb, outer, 0, padHeight, true);

  if (magnets) {
    const topHole = circleRing(cx, cy, magnetRadius, padHeight);
    const pocketFloorRing = circleRing(cx, cy, magnetRadius, floorZ);
    mb.addLoftClosed(pocketFloorRing, topHole, true);
    addPolygonFace(mb, outer, padHeight, [topHole], true);

    if (screws) {
      // M3 through the magnet floor; magnet seats on the remaining annulus.
      const floorScrewTop = circleRing(cx, cy, screwRadius, floorZ);
      const floorScrewBottom = circleRing(cx, cy, screwRadius, 0);
      mb.addLoftClosed(floorScrewBottom, floorScrewTop, true);
      addPolygonFace(
        mb,
        pocketFloorRing.map(({ x, y }) => ({ x, y })),
        floorZ,
        [floorScrewTop],
        true,
      );
      addPolygonFace(mb, outer, 0, [floorScrewBottom], false);
    } else {
      // Closed magnet floor (pocket bottom).
      addDiskFace(mb, cx, cy, magnetRadius, floorZ, true);
      addPolygonFace(mb, outer, 0, [], false);
    }
    return;
  }

  // Screw-only: through-hole with optional countersink.
  const countersink =
    screws &&
    GRIDFINITY.screwCountersinkDiameterMm > GRIDFINITY.screwDiameterMm;
  const countersinkRadius = GRIDFINITY.screwCountersinkDiameterMm / 2;
  const countersinkDepth = countersink
    ? Math.min(countersinkRadius - screwRadius, padHeight * 0.75)
    : 0;
  const topOpeningRadius = countersink ? countersinkRadius : screwRadius;
  const topHole = circleRing(cx, cy, topOpeningRadius, padHeight);
  const bottomHole = circleRing(cx, cy, screwRadius, 0);

  if (countersink && countersinkDepth > 0) {
    const midZ = padHeight - countersinkDepth;
    const midHole = circleRing(cx, cy, screwRadius, midZ);
    mb.addLoftClosed(midHole, topHole, true);
    mb.addLoftClosed(bottomHole, midHole, true);
  } else {
    mb.addLoftClosed(bottomHole, topHole, true);
  }

  addPolygonFace(mb, outer, padHeight, [topHole], true);
  addPolygonFace(mb, outer, 0, [bottomHole], false);
}

/**
 * Lite / quick-print Gridfinity baseplate: open bottom, socket grid only.
 * Outer perimeter uses the standard 4 mm corner radius (no flat corner spots).
 * Optional magnet/screw pads are corner squares only — never a full cell floor.
 * When pads are enabled, socket geometry is raised by the pad height.
 * Optional interconnects cut full-height half-peanut receptacles into the outer rim.
 */
export function buildBaseplateMesh(params: BaseplateMeshParams): BuiltMesh {
  const { columns, rows, profile } = params;
  if (columns < 1 || rows < 1) {
    throw new Error("Baseplate must be at least 1×1");
  }

  const magnets = params.magnets === true;
  const screws = params.screws === true;
  const ultralight = params.ultralight === true;
  const interconnects = params.interconnects === true;
  const padHeight = cornerPadHeightMm(magnets, screws, profile);
  const wantPads = padHeight > 0;

  const spacers = normalizeSpacers(params.spacers);
  const outer = baseplateOuterSizeMm(columns, rows, profile, spacers, {
    magnets,
    screws,
  });
  const pitch = profile.gridSizeMm;
  const topZ = outer.heightMm;
  const mb = new MeshBuilder();
  const cornerRadius = Math.min(
    GRIDFINITY.socketCornerRadiusMm,
    outer.widthMm / 2,
    outer.depthMm / 2,
  );

  const smoothPerimeter: Pt2[] = roundedRectRing(
    outer.widthMm / 2,
    outer.depthMm / 2,
    outer.widthMm,
    outer.depthMm,
    cornerRadius,
    0,
    8,
  ).map(({ x, y }) => ({ x, y }));

  const slotSites = interconnects
    ? peanutSlotsForSegment(
        columns,
        rows,
        profile,
        spacers,
        cornerRadius,
      )
    : [];
  const perimeter =
    slotSites.length > 0
      ? notchPerimeter(smoothPerimeter, slotSites)
      : smoothPerimeter;

  addVerticalWalls(mb, perimeter, 0, topZ, true);

  const levels = socketLevels(GRIDFINITY.socketHeightMm, GRIDFINITY.binClearanceMm).map(
    (level) => ({
      ...level,
      z: level.z + padHeight,
    }),
  );
  const topHoles: Vec3[][] = [];
  const bottomHoles: Vec3[][] = [];
  const holeOffsets = magnetCentersInCell(profile);

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      const { x: cx0, y: cy0 } = cellCenterMm(col, row, profile);
      const cx = cx0 + spacers.westMm;
      const cy = cy0 + spacers.southMm;
      const rings = levels.map((level) =>
        socketPocketRing(cx, cy, pitch, level.insetMm, level.z, ultralight),
      );

      // Open through the pad layer under the socket (same throat as socket bottom).
      if (padHeight > 0) {
        const throatAtBottom = socketPocketRing(
          cx,
          cy,
          pitch,
          levels[0]!.insetMm,
          0,
          ultralight,
        );
        mb.addLoftClosed(throatAtBottom, rings[0]!, true);
        bottomHoles.push(throatAtBottom);
      } else {
        bottomHoles.push(rings[0]!);
      }

      for (let li = 0; li < rings.length - 1; li += 1) {
        mb.addLoftClosed(rings[li]!, rings[li + 1]!, true);
      }

      topHoles.push(rings[rings.length - 1]!);

      if (wantPads) {
        for (const offset of holeOffsets) {
          addCornerHolePad(
            mb,
            cx + offset.x,
            cy + offset.y,
            magnets,
            screws,
            profile,
            padHeight,
          );
        }
      }
    }
  }

  // Outer ring + per-cell holes. Peanut notches go through the full plate height.
  addPolygonFace(mb, perimeter, topZ, topHoles, true);
  addPolygonFace(mb, perimeter, 0, bottomHoles, false);

  return mb.build();
}

export function buildBaseplateMeshFromFeature(
  columns: number,
  rows: number,
  profile: GridfinityProfile,
): BuiltMesh {
  return buildBaseplateMesh({ columns, rows, profile });
}
