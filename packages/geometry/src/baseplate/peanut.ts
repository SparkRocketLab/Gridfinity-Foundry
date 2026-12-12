import {
  PEANUT,
  peanutMaleCenterSpacingMm,
  peanutMaleHalfLengthMm,
  peanutMaleLobeRadiusMm,
  peanutMaleWaistWidthMm,
  peanutSlotDepthMm,
  peanutSlotLobeRadiusMm,
  peanutStripPitchMm,
  peanutStripSizeMm,
  peanutWaistFilletRadiusMm,
  peanutWaistWidthMm,
  type PeanutSlotSite,
} from "@gridfinity-studio/gridfinity";
import {
  MeshBuilder,
  type BuiltMesh,
  type Vec3,
} from "./meshBuilder.js";
import { addPolygonFace, addVerticalWalls } from "../insert/faces.js";

export type Pt2 = { x: number; y: number };

function pushArc(
  pts: Pt2[],
  ox: number,
  oy: number,
  radius: number,
  start: number,
  end: number,
  steps: number,
): void {
  const sweep = end - start;
  for (let i = 0; i <= steps; i += 1) {
    const t = start + (sweep * i) / steps;
    pts.push({
      x: ox + radius * Math.cos(t),
      y: oy + radius * Math.sin(t),
    });
  }
}

/**
 * V3 peanut in local coords: +X along the long axis, CCW, starting at
 * the −X lobe tip. Two circles joined by concave waist fillets.
 */
export function peanutOutlineLocal(
  lobeRadius: number,
  centerSpacing: number,
  waistWidth: number,
  segmentsPerLobe = 16,
): Pt2[] {
  if (!(lobeRadius > 0) || !(centerSpacing > 0) || !(waistWidth > 0)) {
    throw new Error("Peanut requires positive lobe, spacing, and waist");
  }
  if (waistWidth >= 2 * lobeRadius) {
    throw new Error("Peanut waist must be narrower than the lobes");
  }
  const half = centerSpacing / 2;
  const h = waistWidth / 2;
  const fillet = peanutWaistFilletRadiusMm(
    lobeRadius,
    centerSpacing,
    waistWidth,
  );
  const c1x = -half;
  const c2x = half;
  const fTopY = h + fillet;
  const fBotY = -h - fillet;

  const vx = 0 - c1x;
  const vyTop = fTopY - 0;
  const dist = Math.hypot(vx, vyTop);
  const ux = vx / dist;
  const uy = vyTop / dist;
  const tTopLeft = { x: c1x + lobeRadius * ux, y: lobeRadius * uy };
  const tTopRight = { x: c2x - lobeRadius * ux, y: lobeRadius * uy };
  const tBotLeft = { x: c1x + lobeRadius * ux, y: -lobeRadius * uy };
  const tBotRight = { x: c2x - lobeRadius * ux, y: -lobeRadius * uy };

  const aTopLeft = Math.atan2(tTopLeft.y, tTopLeft.x - c1x);
  const aBotLeft = Math.atan2(tBotLeft.y, tBotLeft.x - c1x);
  const aTopRight = Math.atan2(tTopRight.y, tTopRight.x - c2x);
  const aBotRight = Math.atan2(tBotRight.y, tBotRight.x - c2x);
  const aFilletTopLeft = Math.atan2(tTopLeft.y - fTopY, tTopLeft.x);
  const aFilletTopRight = Math.atan2(tTopRight.y - fTopY, tTopRight.x);
  const aFilletBotRight = Math.atan2(tBotRight.y - fBotY, tBotRight.x);
  const aFilletBotLeft = Math.atan2(tBotLeft.y - fBotY, tBotLeft.x);

  const lobeSteps = Math.max(8, segmentsPerLobe);
  const filletSteps = Math.max(6, Math.round(segmentsPerLobe * 0.6));
  const pts: Pt2[] = [];
  // CCW peanut: down the left outside, across the bottom waist, up the
  // right outside, back across the top waist.
  pushArc(
    pts,
    c1x,
    0,
    lobeRadius,
    aTopLeft,
    endAngleVia(aTopLeft, aBotLeft, Math.PI),
    lobeSteps,
  );
  pts.pop();
  pushArc(
    pts,
    0,
    fBotY,
    fillet,
    aFilletBotLeft,
    endAngleVia(aFilletBotLeft, aFilletBotRight, Math.PI / 2),
    filletSteps,
  );
  pts.pop();
  pushArc(
    pts,
    c2x,
    0,
    lobeRadius,
    aBotRight,
    endAngleVia(aBotRight, aTopRight, 0),
    lobeSteps,
  );
  pts.pop();
  pushArc(
    pts,
    0,
    fTopY,
    fillet,
    aFilletTopRight,
    endAngleVia(aFilletTopRight, aFilletTopLeft, -Math.PI / 2),
    filletSteps,
  );
  pts.pop();
  return pts;
}

/**
 * Outline of the V3 peanut (two lobes + filleted waist), CCW.
 * Long axis along `angleRad` (direction from lobe 1 → lobe 2).
 */
export function peanutOutline(
  cx: number,
  cy: number,
  angleRad: number,
  lobeRadius: number,
  centerSpacing: number,
  segmentsPerLobe = 16,
  waistWidth: number = peanutWaistWidthMm(lobeRadius, centerSpacing),
): Pt2[] {
  const local = peanutOutlineLocal(
    lobeRadius,
    centerSpacing,
    waistWidth,
    segmentsPerLobe,
  );
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  return local.map((p) => ({
    x: cx + p.x * cos - p.y * sin,
    y: cy + p.x * sin + p.y * cos,
  }));
}

/** Male peanut solid (print key). */
export function buildPeanutMesh(
  heightMm: number = PEANUT.heightMm,
): BuiltMesh {
  const outline = peanutOutline(
    0,
    0,
    0,
    peanutMaleLobeRadiusMm(),
    peanutMaleCenterSpacingMm(),
    18,
    peanutMaleWaistWidthMm(),
  );
  const mb = new MeshBuilder();
  addVerticalWalls(mb, outline, 0, heightMm, false);
  addPolygonFace(mb, outline, 0, [], false);
  addPolygonFace(mb, outline, heightMm, [], true);
  return mb.build();
}

export { peanutStripPitchMm, peanutStripSizeMm };

function sprueOutline(
  count: number,
  widthMm: number,
  runnerY0: number,
  runnerY1: number,
  earY1: number,
  earMm: number,
  halfLen: number,
  pitch: number,
  nubW: number,
  nubSouth: number,
): Pt2[] {
  const pts: Pt2[] = [{ x: 0, y: runnerY0 }];
  for (let i = 0; i < count; i += 1) {
    const cx = earMm + halfLen + i * pitch;
    const x0 = cx - nubW / 2;
    const x1 = cx + nubW / 2;
    pts.push({ x: x0, y: runnerY0 });
    pts.push({ x: x0, y: nubSouth });
    pts.push({ x: x1, y: nubSouth });
    pts.push({ x: x1, y: runnerY0 });
  }
  pts.push({ x: widthMm, y: runnerY0 });
  pts.push({ x: widthMm, y: earY1 });
  pts.push({ x: widthMm - earMm, y: earY1 });
  pts.push({ x: widthMm - earMm, y: runnerY1 });
  pts.push({ x: earMm, y: runnerY1 });
  pts.push({ x: earMm, y: earY1 });
  pts.push({ x: 0, y: earY1 });
  return pts;
}

/**
 * Printable snap-sprue: one manifold runner (ears + nubs) plus manifold
 * peanut keys. Overlapping boxes were non-manifold in Bambu Studio.
 */
export function buildPeanutStripMesh(
  count: number,
  prototype?: BuiltMesh,
  heightMm: number = PEANUT.heightMm,
): BuiltMesh {
  const n = Math.max(1, Math.floor(count));
  const key = prototype ?? buildPeanutMesh(heightMm);
  const halfLen = peanutMaleHalfLengthMm();
  const peanutW = peanutMaleLobeRadiusMm() * 2;
  const pitch = peanutStripPitchMm();
  const ear = PEANUT.sprueEarMm;
  const nubW = PEANUT.sprueNubWidthMm;
  const nubLen = PEANUT.sprueNubLengthMm;
  const runnerW = PEANUT.sprueRunnerWidthMm;
  const sprueZ = PEANUT.raftThicknessMm;
  const size = peanutStripSizeMm(n);
  const runnerY0 = peanutW + nubLen;
  const runnerY1 = runnerY0 + runnerW;
  const earY1 = runnerY0 + ear;
  const nubSouth = peanutMaleLobeRadiusMm();
  const mb = new MeshBuilder();
  const sprue = sprueOutline(
    n,
    size.widthMm,
    runnerY0,
    runnerY1,
    earY1,
    ear,
    halfLen,
    pitch,
    nubW,
    nubSouth,
  );
  addVerticalWalls(mb, sprue, 0, sprueZ, false);
  addPolygonFace(mb, sprue, 0, [], false);
  addPolygonFace(mb, sprue, sprueZ, [], true);
  for (let i = 0; i < n; i += 1) {
    mb.appendMesh(
      key,
      ear + halfLen + i * pitch,
      PEANUT.lobeRadiusMm,
      0,
    );
  }
  return mb.build();
}

/**
 * Normalize an angle delta into (-π, π].
 */
function deltaAngle(from: number, to: number): number {
  let d = to - from;
  while (d <= -Math.PI) {
    d += Math.PI * 2;
  }
  while (d > Math.PI) {
    d -= Math.PI * 2;
  }
  return d;
}

/** End angle so the sweep `start → end` passes through `via`. */
function endAngleVia(start: number, end: number, via: number): number {
  let sweep = deltaAngle(start, end);
  const viaDelta = deltaAngle(start, via);
  if (sweep * viaDelta < 0 || Math.abs(viaDelta) > Math.abs(sweep) + 1e-9) {
    sweep += sweep > 0 ? -Math.PI * 2 : Math.PI * 2;
  }
  return start + sweep;
}

/**
 * Half-peanut notch for an edge slot: inner lobe + waist, endpoints on the
 * plate edge. Two abutting plates each contribute one lobe so the male
 * peanut fills the combined cavity.
 *
 * Path is ordered for CCW perimeter traversal (south L→R, east S→N, etc.).
 */
export function halfPeanutNotch(
  site: PeanutSlotSite,
  lobeRadius: number = peanutSlotLobeRadiusMm(),
  centerSpacing: number = PEANUT.centerSpacingMm,
  segments = 20,
): Pt2[] {
  const ox = Math.cos(site.outwardAngleRad);
  const oy = Math.sin(site.outwardAngleRad);
  const tx = -oy;
  const ty = ox;
  const waist = peanutWaistWidthMm(lobeRadius, centerSpacing);
  const local = peanutOutlineLocal(lobeRadius, centerSpacing, waist, segments);
  // Local +X is the long axis. The inner half (x ≥ 0) is the right lobe,
  // walked CCW from the bottom waist to the top waist.
  const eps = 0.02;
  const n = local.length;
  let startIndex = 0;
  for (let i = 0; i < n; i += 1) {
    const prev = local[(i + n - 1) % n]!;
    const p = local[i]!;
    if (prev.x < 0 && p.x >= 0) {
      startIndex = i;
      break;
    }
  }
  const inner: Pt2[] = [];
  for (let k = 0; k < n; k += 1) {
    const p = local[(startIndex + k) % n]!;
    if (p.x < -eps && inner.length > 0) {
      break;
    }
    if (p.x >= -eps) {
      inner.push(p);
    }
  }
  const h = waist / 2;
  const start: Pt2 = { x: site.x - tx * h, y: site.y - ty * h };
  const end: Pt2 = { x: site.x + tx * h, y: site.y + ty * h };
  const world = inner.map((p) => {
    const inward = p.x;
    const along = p.y;
    return {
      x: site.x - ox * inward + tx * along,
      y: site.y - oy * inward + ty * along,
    };
  });
  const pts: Pt2[] = [start];
  for (const p of world) {
    const last = pts[pts.length - 1]!;
    if (Math.hypot(p.x - last.x, p.y - last.y) < 0.02) {
      continue;
    }
    pts.push(p);
  }
  const last = pts[pts.length - 1]!;
  if (Math.hypot(end.x - last.x, end.y - last.y) >= 0.02) {
    pts.push(end);
  } else {
    pts[pts.length - 1] = end;
  }
  return pts;
}

/**
 * Insert peanut notches into a CCW rounded-rect perimeter.
 */
export function notchPerimeter(
  perimeter: Pt2[],
  sites: PeanutSlotSite[],
): Pt2[] {
  if (sites.length === 0) {
    return perimeter;
  }

  const lobeR = peanutSlotLobeRadiusMm();
  const fitMargin = peanutWaistWidthMm(lobeR) / 2 + 0.35;

  const result: Pt2[] = [];
  const used = new Set<PeanutSlotSite>();

  for (let i = 0; i < perimeter.length; i += 1) {
    const a = perimeter[i]!;
    const b = perimeter[(i + 1) % perimeter.length]!;
    result.push(a);

    const edgeLen = Math.hypot(b.x - a.x, b.y - a.y);
    if (edgeLen < 1e-6) {
      continue;
    }
    const ex = (b.x - a.x) / edgeLen;
    const ey = (b.y - a.y) / edgeLen;

    const onSeg = sites
      .filter((site) => {
        if (used.has(site)) {
          return false;
        }
        const t = (site.x - a.x) * ex + (site.y - a.y) * ey;
        const px = a.x + t * ex;
        const py = a.y + t * ey;
        const dist = Math.hypot(site.x - px, site.y - py);
        return dist < 0.85 && t > fitMargin && t < edgeLen - fitMargin;
      })
      .sort((s1, s2) => {
        const t1 = (s1.x - a.x) * ex + (s1.y - a.y) * ey;
        const t2 = (s2.x - a.x) * ex + (s2.y - a.y) * ey;
        return t1 - t2;
      });

    for (const site of onSeg) {
      used.add(site);
      const notch = halfPeanutNotch(site);
      for (const p of notch) {
        const last = result[result.length - 1]!;
        if (Math.hypot(p.x - last.x, p.y - last.y) < 0.02) {
          continue;
        }
        result.push(p);
      }
    }
  }

  return result;
}

/** Half-peanut pocket ceilings at slot depth. */
export function peanutPocketCaps(
  sites: PeanutSlotSite[],
  z: number = peanutSlotDepthMm(),
): Vec3[][] {
  return sites.map((site) =>
    halfPeanutNotch(site).map(({ x, y }) => ({ x, y, z })),
  );
}
