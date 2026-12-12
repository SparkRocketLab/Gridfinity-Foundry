import type { GridfinityProfile } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  PEANUT,
  baseplateOuterSizeMm,
  cellCenterMm,
  cornerPadHeightMm,
  magnetCentersInCell,
  normalizeSpacers,
  peanutSlotHasInteriorBacking,
  peanutSlotLobeRadiusMm,
  peanutSlotsForSegment,
  type PeanutSlotSite,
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
 * Matches printed Gridfinity plates bins actually seat in:
 *   0.7 mm lower 45° → 1.8 mm vertical at 2.15 mm inset → 2.15 mm upper 45°
 *   to a knife-edge top on the 42 mm grid. Open bottom.
 * Do not add bin-clearance as a top web — that shrinks the throat until
 * a 41.5 mm magnet-base cannot drop in.
 */
export function socketLevels(
  topZ: number = GRIDFINITY.socketHeightMm,
  _clearanceMm: number = GRIDFINITY.binClearanceMm,
): ProfileLevel[] {
  const small = GRIDFINITY.socketSmallTaperMm;
  const big = GRIDFINITY.socketBigTaperMm;
  const insetTop = 0;
  const insetWall = big;
  const insetBottom = big + small;
  const zAfterSmall = small;
  const zAfterVertical = topZ - big;

  return [
    { z: 0, insetMm: insetBottom },
    { z: zAfterSmall, insetMm: insetWall },
    { z: zAfterVertical, insetMm: insetWall },
    { z: topZ, insetMm: insetTop },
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
 * Middle 30% of each side is thin; both ends are mirrored 45° chamfers
 * (along-run = step depth). Corner fillets stay untouched.
 */
export function ultralightPocketRing(
  cx: number,
  cy: number,
  pitch: number,
  cornerInset: number,
  midInset: number,
  z: number,
  segmentsPerCorner = 5,
  thinSegments = 3,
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
  const bump = hm - hc;
  const thinFrac = 0.3;
  const layoutBump =
    GRIDFINITY.socketBigTaperMm +
    GRIDFINITY.binClearanceMm / 2 -
    GRIDFINITY.ultralightWallMm / 2;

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

    const push = (along: number, out: number) => {
      points.push({
        x: startX + tx * along + nx * out,
        y: startY + ty * along + ny * out,
        z,
      });
    };

    const thinLen = span * thinFrac;
    const thinStart = (span - thinLen) / 2;
    // True 45° while thinned; fixed run when flat so loft point counts match.
    const chamfer = Math.min(bump > 1e-6 ? bump : layoutBump, thinStart);

    const halfPts: Array<{ along: number; out: number }> = [];
    for (let i = 1; i <= shoulderSegments; i += 1) {
      halfPts.push({
        along: ((thinStart - chamfer) * i) / (shoulderSegments + 1),
        out: 0,
      });
    }
    halfPts.push({ along: thinStart - chamfer, out: 0 });
    halfPts.push({ along: thinStart, out: bump });
    for (let i = 1; i <= thinSegments; i += 1) {
      const along = thinStart + (thinLen * i) / (thinSegments + 1);
      if (along < span / 2 - 1e-9) {
        halfPts.push({ along, out: bump });
      }
    }
    halfPts.push({ along: span / 2, out: bump });

    for (const p of halfPts) {
      push(p.along, p.out);
    }
    for (let i = halfPts.length - 2; i >= 0; i -= 1) {
      const p = halfPts[i]!;
      push(span - p.along, p.out);
    }
  }

  return points;
}

function densifyLongEdges(ring: Vec3[], sideSamples: number): Vec3[] {
  if (sideSamples <= 0 || ring.length < 3) {
    return ring;
  }
  const out: Vec3[] = [];
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    out.push(a);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 2) {
      continue;
    }
    for (let s = 1; s <= sideSamples; s += 1) {
      const t = s / (sideSamples + 1);
      out.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t,
      });
    }
  }
  return out;
}

/**
 * Extra inner-wall inset at a socket-ring vertex for mid-edge peanut slots.
 * T-junctions already have the interior web and must not grow a box into
 * the cell. Scale goes to 0 at the knife-edge so bins still seat.
 */
function peanutPadExtraInset(
  x: number,
  y: number,
  cx: number,
  cy: number,
  pitch: number,
  inset: number,
  sites: PeanutSlotSite[],
): { dx: number; dy: number } {
  const wall = GRIDFINITY.socketBigTaperMm;
  const scale = wall <= 0 ? 0 : Math.min(1, inset / wall);
  if (scale <= 0 || sites.length === 0) {
    return { dx: 0, dy: 0 };
  }
  const half = pitch / 2;
  const halfW = peanutSlotLobeRadiusMm() + PEANUT.lineWidthMm;
  const blend = Math.max(PEANUT.rimPadMm, 1);
  let dx = 0;
  let dy = 0;
  for (const site of sites) {
    const ox = Math.cos(site.outwardAngleRad);
    const oy = Math.sin(site.outwardAngleRad);
    const siteOut = (site.x - cx) * ox + (site.y - cy) * oy;
    if (Math.abs(siteOut - half) > 1) {
      continue;
    }
    const vOut = (x - cx) * ox + (y - cy) * oy;
    if (vOut < half - inset - 1.5) {
      continue;
    }
    const tx = -oy;
    const ty = ox;
    const along = Math.abs((x - site.x) * tx + (y - site.y) * ty);
    if (along >= halfW + blend) {
      continue;
    }
    const alongScale =
      along <= halfW
        ? 1
        : 0.5 * (1 + Math.cos((Math.PI * (along - halfW)) / blend));
    const extra = PEANUT.rimPadMm * scale * alongScale;
    dx -= extra * ox;
    dy -= extra * oy;
  }
  return { dx, dy };
}

export function applyPeanutPadsToRing(
  ring: Vec3[],
  cx: number,
  cy: number,
  pitch: number,
  inset: number,
  sites: PeanutSlotSite[],
): Vec3[] {
  if (sites.length === 0) {
    return ring;
  }
  return ring.map((p) => {
    const { dx, dy } = peanutPadExtraInset(
      p.x,
      p.y,
      cx,
      cy,
      pitch,
      inset,
      sites,
    );
    if (dx === 0 && dy === 0) {
      return p;
    }
    return { x: p.x + dx, y: p.y + dy, z: p.z };
  });
}

export function socketPocketRing(
  cx: number,
  cy: number,
  pitch: number,
  inset: number,
  z: number,
  ultralight: boolean,
  padSites: PeanutSlotSite[] = [],
): Vec3[] {
  const raw = ultralight
    ? ultralightPocketRing(
        cx,
        cy,
        pitch,
        inset,
        Math.min(inset, GRIDFINITY.ultralightWallMm / 2),
        z,
      )
    : densifyLongEdges(
        pocketRing(cx, cy, pitch, inset, z),
        padSites.length > 0 ? 12 : 0,
      );
  return applyPeanutPadsToRing(raw, cx, cy, pitch, inset, padSites);
}

/** Rings for ultralight: follow every socket level, thinning mid-span walls. */
function ultralightSocketRings(
  cx: number,
  cy: number,
  pitch: number,
  levels: ProfileLevel[],
  padSites: PeanutSlotSite[] = [],
  taperSteps = 6,
): Vec3[][] {
  const targetMid = GRIDFINITY.ultralightWallMm / 2;
  const rings: Vec3[][] = [];
  const first = levels[0];
  if (!first) {
    return rings;
  }
  const push = (inset: number, z: number, top = false) => {
    const mid = top ? inset : Math.min(inset, targetMid);
    rings.push(
      applyPeanutPadsToRing(
        ultralightPocketRing(cx, cy, pitch, inset, mid, z),
        cx,
        cy,
        pitch,
        inset,
        padSites,
      ),
    );
  };
  push(first.insetMm, first.z);
  for (let i = 0; i < levels.length - 1; i += 1) {
    const a = levels[i]!;
    const b = levels[i + 1]!;
    const insetChanges = Math.abs(b.insetMm - a.insetMm) > 1e-6;
    const steps = insetChanges ? taperSteps : 1;
    const lastSegment = i === levels.length - 2;
    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps;
      const inset = a.insetMm + (b.insetMm - a.insetMm) * t;
      const z = a.z + (b.z - a.z) * t;
      push(inset, z, lastSegment && s === steps);
    }
  }
  return rings;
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

  const padSites = slotSites.filter(
    (site) =>
      !peanutSlotHasInteriorBacking(site, columns, rows, profile, spacers),
  );

  const levels = socketLevels(
    GRIDFINITY.socketHeightMm,
    GRIDFINITY.binClearanceMm,
  ).map((level) => ({
    ...level,
    z: level.z + padHeight,
  }));
  const topHoles: Vec3[][] = [];
  const bottomHoles: Vec3[][] = [];
  const holeOffsets = magnetCentersInCell(profile);

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      const { x: cx0, y: cy0 } = cellCenterMm(col, row, profile);
      const cx = cx0 + spacers.westMm;
      const cy = cy0 + spacers.southMm;
      const rings = ultralight
        ? ultralightSocketRings(cx, cy, pitch, levels, padSites)
        : levels.map((level) =>
            socketPocketRing(
              cx,
              cy,
              pitch,
              level.insetMm,
              level.z,
              false,
              padSites,
            ),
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
          padSites,
        );
        mb.addLoftClosed(throatAtBottom, rings[0]!, true);
        bottomHoles.push(throatAtBottom);
      } else {
        bottomHoles.push(rings[0]!);
      }

      for (let li = 0; li < rings.length - 1; li += 1) {
        mb.addLoftClosed(rings[li]!, rings[li + 1]!, true);
      }

      const topRing = rings[rings.length - 1]!;
      // Knife-edge tops touch neighboring cells; earcut needs a hairline gap.
      topHoles.push(
        levels[levels.length - 1]!.insetMm < 0.08
          ? socketPocketRing(
              cx,
              cy,
              pitch,
              0.05,
              topRing[0]!.z,
              ultralight,
              padSites,
            )
          : topRing,
      );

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
