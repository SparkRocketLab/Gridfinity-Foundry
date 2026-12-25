import { GRIDFINITY } from "@gridfinity-studio/gridfinity";
import type { Vec2 } from "./types.js";

/**
 * Ultralight socket outline: full-thickness corners, thinned mid-span walls.
 * Matches Foundry `ultralightPocketRing` in XY.
 */
export function ultralightRing(
  cx: number,
  cy: number,
  pitch: number,
  cornerInset: number,
  midInset: number,
  segmentsPerCorner = 5,
  thinSegments = 3,
  shoulderSegments = 2,
): Vec2[] {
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

  const points: Vec2[] = [];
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
      });
    };

    const thinLen = span * thinFrac;
    const thinStart = (span - thinLen) / 2;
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
