import type { GridfinityProfile } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  baseplateOuterSizeMm,
  cellCenterMm,
  normalizeSpacers,
} from "@gridfinity-studio/gridfinity";
import earcut from "earcut";
import {
  MeshBuilder,
  roundedRectRing,
  type BuiltMesh,
  type Vec3,
} from "./meshBuilder.js";

export type BaseplateMeshParams = {
  columns: number;
  rows: number;
  profile: GridfinityProfile;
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

/**
 * Lite / quick-print Gridfinity baseplate: open bottom, socket grid only.
 * Outer perimeter uses the standard 4 mm corner radius (no flat corner spots).
 */
export function buildBaseplateMesh(params: BaseplateMeshParams): BuiltMesh {
  const { columns, rows, profile } = params;
  if (columns < 1 || rows < 1) {
    throw new Error("Baseplate must be at least 1×1");
  }

  const spacers = normalizeSpacers(params.spacers);
  const outer = baseplateOuterSizeMm(columns, rows, profile, spacers);
  const pitch = profile.gridSizeMm;
  const topZ = outer.heightMm;
  const mb = new MeshBuilder();
  const cornerRadius = Math.min(
    GRIDFINITY.socketCornerRadiusMm,
    outer.widthMm / 2,
    outer.depthMm / 2,
  );

  const perimeter = roundedRectRing(
    outer.widthMm / 2,
    outer.depthMm / 2,
    outer.widthMm,
    outer.depthMm,
    cornerRadius,
    0,
    8,
  ).map(({ x, y }) => ({ x, y }));

  addVerticalWalls(mb, perimeter, 0, topZ, true);

  const levels = socketLevels(topZ, GRIDFINITY.binClearanceMm);
  const topHoles: Vec3[][] = [];
  const bottomHoles: Vec3[][] = [];

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      const { x: cx0, y: cy0 } = cellCenterMm(col, row, profile);
      const cx = cx0 + spacers.westMm;
      const cy = cy0 + spacers.southMm;
      const rings = levels.map((level) =>
        pocketRing(cx, cy, pitch, level.insetMm, level.z),
      );

      for (let li = 0; li < rings.length - 1; li += 1) {
        mb.addLoftClosed(rings[li]!, rings[li + 1]!, true);
      }

      topHoles.push(rings[rings.length - 1]!);
      bottomHoles.push(rings[0]!);
    }
  }

  // Single rounded outer ring + per-cell holes (holes must not touch — see socketLevels).
  // This keeps corner radii on the top/bottom faces, including spacer rims.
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
