import {
  PEANUT,
  peanutSlotDepthMm,
  peanutSlotLobeRadiusMm,
  type PeanutSlotSite,
} from "@gridfinity-studio/gridfinity";
import {
  MeshBuilder,
  type BuiltMesh,
  type Vec3,
} from "./meshBuilder.js";

export type Pt2 = { x: number; y: number };

/**
 * Outline of two overlapping circles (figure-8 / peanut), CCW.
 * Long axis along `angleRad` (direction from lobe 1 → lobe 2).
 */
export function peanutOutline(
  cx: number,
  cy: number,
  angleRad: number,
  lobeRadius: number,
  centerSpacing: number,
  segmentsPerLobe = 16,
): Pt2[] {
  if (!(lobeRadius > 0) || !(centerSpacing > 0) || centerSpacing >= 2 * lobeRadius) {
    throw new Error("Peanut requires 0 < centerSpacing < 2 × lobeRadius");
  }
  const half = centerSpacing / 2;
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const c1x = cx - half * cos;
  const c1y = cy - half * sin;
  const c2x = cx + half * cos;
  const c2y = cy + half * sin;

  const theta = Math.acos(
    Math.min(1, Math.max(-1, centerSpacing / (2 * lobeRadius))),
  );

  const pts: Pt2[] = [];
  const pushArc = (
    ox: number,
    oy: number,
    start: number,
    end: number,
    steps: number,
  ) => {
    for (let i = 0; i <= steps; i += 1) {
      const t = start + ((end - start) * i) / steps;
      pts.push({
        x: ox + lobeRadius * Math.cos(t),
        y: oy + lobeRadius * Math.sin(t),
      });
    }
  };

  const a12 = angleRad;
  pushArc(c1x, c1y, a12 + theta, a12 - theta + Math.PI * 2, segmentsPerLobe);
  pts.pop();
  const a21 = angleRad + Math.PI;
  pushArc(c2x, c2y, a21 + theta, a21 - theta + Math.PI * 2, segmentsPerLobe);
  pts.pop();

  return pts;
}

/** Male peanut solid (print key). */
export function buildPeanutMesh(
  heightMm: number = PEANUT.heightMm,
): BuiltMesh {
  const outline = peanutOutline(
    0,
    0,
    0,
    PEANUT.lobeRadiusMm,
    PEANUT.centerSpacingMm,
    18,
  );
  const mb = new MeshBuilder();
  const lower: Vec3[] = outline.map(({ x, y }) => ({ x, y, z: 0 }));
  const upper: Vec3[] = outline.map(({ x, y }) => ({ x, y, z: heightMm }));
  mb.addLoftClosed(lower, upper, false);
  mb.addPolygonCap(lower, false);
  mb.addPolygonCap(upper, true);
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

/**
 * Half-peanut notch for an edge slot: circular lobe arc whose endpoints lie
 * exactly on the plate edge. Two abutting plates each contribute one lobe so
 * the male peanut fills the combined cavity.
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
  // CCW tangent with interior on the left.
  const tx = -oy;
  const ty = ox;

  const half = centerSpacing / 2;
  if (half >= lobeRadius) {
    throw new Error("Peanut center spacing must be < 2 × lobe radius");
  }

  // Inner lobe center sits inward from the edge by `half`.
  const icx = site.x - half * ox;
  const icy = site.y - half * oy;
  const chordHalf = Math.sqrt(lobeRadius * lobeRadius - half * half);

  // Endpoints on the edge, ordered along CCW tangent.
  const start: Pt2 = {
    x: site.x - tx * chordHalf,
    y: site.y - ty * chordHalf,
  };
  const end: Pt2 = {
    x: site.x + tx * chordHalf,
    y: site.y + ty * chordHalf,
  };

  const aStart = Math.atan2(start.y - icy, start.x - icx);
  const aEnd = Math.atan2(end.y - icy, end.x - icx);
  // Tip further into the plate (opposite outward).
  const tipAngle = Math.atan2(-oy, -ox);
  // Sweep start → tip → end (the long way into the plate).
  let sweep = deltaAngle(aStart, aEnd);
  const viaTip = deltaAngle(aStart, tipAngle);
  // If the short sweep does not pass the tip, take the long way.
  if (sweep * viaTip < 0 || Math.abs(viaTip) > Math.abs(sweep) + 1e-9) {
    if (sweep > 0) {
      sweep -= Math.PI * 2;
    } else {
      sweep += Math.PI * 2;
    }
  }

  const pts: Pt2[] = [start];
  for (let i = 1; i < segments; i += 1) {
    const t = aStart + (sweep * i) / segments;
    pts.push({
      x: icx + lobeRadius * Math.cos(t),
      y: icy + lobeRadius * Math.sin(t),
    });
  }
  pts.push(end);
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
  const half = PEANUT.centerSpacingMm / 2;
  const chordHalf = Math.sqrt(Math.max(0, lobeR * lobeR - half * half));
  // Slot must fit on the segment with a little margin past the chord.
  const fitMargin = chordHalf + 0.35;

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
