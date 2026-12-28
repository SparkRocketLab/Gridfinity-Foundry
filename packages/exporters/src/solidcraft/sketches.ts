import type { Vec2 } from "./types.js";

type SketchPoint = {
  id: string;
  pos: number[];
  fixed: boolean;
  exprs?: { x: string; y: string };
};

type SketchCurve = {
  id: string;
  type: string;
  a?: number;
  b?: number;
  c?: number;
  construction: boolean;
};

type SketchConstraint = Record<string, unknown>;

export type BuiltSketch = {
  points: SketchPoint[];
  curves: SketchCurve[];
  constraints: SketchConstraint[];
  counters: { a: number; corner: number; k: number; l: number; p: number };
};

function ringPoints(points: Vec2[]): Vec2[] {
  const ring: Vec2[] = [];
  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      continue;
    }
    const previous = ring[ring.length - 1];
    if (previous && Math.hypot(previous.x - point.x, previous.y - point.y) < 0.05) {
      continue;
    }
    ring.push({ x: point.x, y: point.y });
  }
  if (ring.length > 2) {
    const first = ring[0]!;
    const last = ring[ring.length - 1]!;
    if (Math.hypot(first.x - last.x, first.y - last.y) < 0.05) {
      ring.pop();
    }
  }
  return ring;
}

/** Constrained rounded rectangle. Corners may be expressions. */
export function roundedRectSketch(options: {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  radius: number;
  x0Expr?: string;
  y0Expr?: string;
  x1Expr?: string;
  y1Expr?: string;
  radiusParam?: string;
}): BuiltSketch {
  const r = Math.max(0.1, options.radius);
  const { x0, y0, x1, y1 } = options;
  const points: SketchPoint[] = [
    { id: "origin", pos: [0, 0], fixed: true },
    {
      id: "corner1",
      pos: [x0, y0],
      fixed: true,
      exprs: { x: options.x0Expr ?? String(x0), y: options.y0Expr ?? String(y0) },
    },
    {
      id: "corner2",
      pos: [x1, y1],
      fixed: true,
      exprs: {
        x: options.x1Expr ?? String(x1),
        y: options.y1Expr ?? String(y1),
      },
    },
    { id: "p5", pos: [x0 + r, y0], fixed: false },
    { id: "p6", pos: [x0, y0 + r], fixed: false },
    { id: "a1.center", pos: [x0 + r, y0 + r], fixed: false },
    { id: "p7", pos: [x1 - r, y0], fixed: false },
    { id: "p8", pos: [x1, y0 + r], fixed: false },
    { id: "a2.center", pos: [x1 - r, y0 + r], fixed: false },
    { id: "p9", pos: [x1, y1 - r], fixed: false },
    { id: "p10", pos: [x1 - r, y1], fixed: false },
    { id: "a3.center", pos: [x1 - r, y1 - r], fixed: false },
    { id: "p11", pos: [x0 + r, y1], fixed: false },
    { id: "p12", pos: [x0, y1 - r], fixed: false },
    { id: "a4.center", pos: [x0 + r, y1 - r], fixed: false },
    { id: "p13", pos: [(x0 + x1) / 2, (y0 + y1) / 2], fixed: false },
  ];
  const curves: SketchCurve[] = [
    { id: "l1", type: "line", a: 3, b: 6, construction: false },
    { id: "l2", type: "line", a: 7, b: 9, construction: false },
    { id: "l3", type: "line", a: 10, b: 12, construction: false },
    { id: "l4", type: "line", a: 13, b: 4, construction: false },
    { id: "a1", type: "arc", c: 5, a: 4, b: 3, construction: false },
    { id: "a2", type: "arc", c: 8, a: 6, b: 7, construction: false },
    { id: "a3", type: "arc", c: 11, a: 9, b: 10, construction: false },
    { id: "a4", type: "arc", c: 14, a: 12, b: 13, construction: false },
    { id: "l5", type: "line", a: 5, b: 11, construction: true },
  ];
  const constraints: SketchConstraint[] = [
    { id: "k1", type: "horizontal", l: 0 },
    { id: "k2", type: "horizontal", l: 2 },
    { id: "k3", type: "vertical", l: 1 },
    { id: "k4", type: "vertical", l: 3 },
    ...(Math.abs(x0) < 1e-9 && Math.abs(y0) < 1e-9
      ? [{ id: "k5", type: "coincident", p: 0, q: 1 }]
      : []),
    { id: "k6", type: "point_on_curve", p: 1, c: 0 },
    { id: "k7", type: "point_on_curve", p: 1, c: 3 },
    { id: "k8", type: "tangent", a: 0, b: 4 },
    { id: "k9", type: "tangent", a: 3, b: 4 },
    {
      id: "k10",
      type: "radius",
      c: 4,
      value: r,
      ...(options.radiusParam ? { param: options.radiusParam } : {}),
    },
    { id: "k11", type: "tangent", a: 0, b: 5 },
    { id: "k12", type: "tangent", a: 1, b: 5 },
    { id: "k13", type: "equal", a: 4, b: 5 },
    { id: "k14", type: "point_on_curve", p: 2, c: 1 },
    { id: "k15", type: "point_on_curve", p: 2, c: 2 },
    { id: "k16", type: "tangent", a: 1, b: 6 },
    { id: "k17", type: "tangent", a: 2, b: 6 },
    { id: "k18", type: "equal", a: 4, b: 6 },
    { id: "k19", type: "tangent", a: 2, b: 7 },
    { id: "k20", type: "tangent", a: 3, b: 7 },
    { id: "k21", type: "equal", a: 4, b: 7 },
    { id: "k22", type: "midpoint", p: 15, l: 8 },
  ];
  return {
    points,
    curves,
    constraints,
    counters: { a: 4, corner: 2, k: 22, l: 5, p: 13 },
  };
}

export function rectangleSketch(options: {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  x0Expr?: string;
  y0Expr?: string;
  x1Expr?: string;
  y1Expr?: string;
}): BuiltSketch {
  const { x0, y0, x1, y1 } = options;
  const points: SketchPoint[] = [
    { id: "origin", pos: [0, 0], fixed: true },
    {
      id: "p1",
      pos: [x0, y0],
      fixed: true,
      exprs: { x: options.x0Expr ?? String(x0), y: options.y0Expr ?? String(y0) },
    },
    {
      id: "p2",
      pos: [x1, y0],
      fixed: true,
      exprs: { x: options.x1Expr ?? String(x1), y: options.y0Expr ?? String(y0) },
    },
    {
      id: "p3",
      pos: [x1, y1],
      fixed: true,
      exprs: { x: options.x1Expr ?? String(x1), y: options.y1Expr ?? String(y1) },
    },
    {
      id: "p4",
      pos: [x0, y1],
      fixed: true,
      exprs: { x: options.x0Expr ?? String(x0), y: options.y1Expr ?? String(y1) },
    },
  ];
  return {
    points,
    curves: [
      { id: "l1", type: "line", a: 1, b: 2, construction: false },
      { id: "l2", type: "line", a: 2, b: 3, construction: false },
      { id: "l3", type: "line", a: 3, b: 4, construction: false },
      { id: "l4", type: "line", a: 4, b: 1, construction: false },
    ],
    constraints: [
      { id: "k1", type: "horizontal", l: 0 },
      { id: "k2", type: "vertical", l: 1 },
      { id: "k3", type: "horizontal", l: 2 },
      { id: "k4", type: "vertical", l: 3 },
    ],
    counters: { a: 0, corner: 0, k: 4, l: 4, p: 4 },
  };
}

/** Closed polygon that keeps every vertex so lip lofts can share a ring. */
export function closedRingSketch(pointsIn: Vec2[]): BuiltSketch {
  const ring = pointsIn.filter(
    (point) => Number.isFinite(point.x) && Number.isFinite(point.y),
  );
  if (ring.length < 3) {
    throw new Error("Closed ring needs at least 3 points");
  }
  const points: SketchPoint[] = [{ id: "origin", pos: [0, 0], fixed: true }];
  const curves: SketchCurve[] = [];
  const constraints: SketchConstraint[] = [];
  ring.forEach((point, index) => {
    points.push({
      id: `v${index + 1}`,
      pos: [point.x, point.y],
      fixed: true,
      exprs: { x: `${point.x}`, y: `${point.y}` },
    });
  });
  ring.forEach((_, index) => {
    const a = index + 1;
    const b = ((index + 1) % ring.length) + 1;
    curves.push({
      id: `vl${index + 1}`,
      type: "line",
      a,
      b,
      construction: false,
    });
    const dx = Math.abs(ring[index]!.x - ring[(index + 1) % ring.length]!.x);
    const dy = Math.abs(ring[index]!.y - ring[(index + 1) % ring.length]!.y);
    if (dy < 1e-6) {
      constraints.push({
        id: `k${constraints.length + 1}`,
        type: "horizontal",
        l: curves.length - 1,
      });
    } else if (dx < 1e-6) {
      constraints.push({
        id: `k${constraints.length + 1}`,
        type: "vertical",
        l: curves.length - 1,
      });
    }
  });
  return {
    points,
    curves,
    constraints,
    counters: {
      a: 0,
      corner: 0,
      k: constraints.length,
      l: curves.length,
      p: points.length - 1,
    },
  };
}

export function polygonSketch(
  pointsIn: Vec2[],
  exprs?: Array<{ x: string; y: string }>,
  holes: Vec2[][] = [],
  holeExprs: Array<Array<{ x: string; y: string }>> = [],
): BuiltSketch {
  const ring = ringPoints(pointsIn);
  if (ring.length < 3) {
    throw new Error("Pocket outline needs at least 3 points");
  }
  const points: SketchPoint[] = [{ id: "origin", pos: [0, 0], fixed: true }];
  const curves: SketchCurve[] = [];
  const constraints: SketchConstraint[] = [];
  const addRing = (loop: Vec2[], prefix: string, exprRing?: Array<{ x: string; y: string }>) => {
    const start = points.length;
    loop.forEach((point, index) => {
      const expr = exprRing?.[index];
      points.push({
        id: `${prefix}${index + 1}`,
        pos: [point.x, point.y],
        fixed: true,
        exprs: expr ?? { x: `${point.x}`, y: `${point.y}` },
      });
    });
    loop.forEach((_, index) => {
      const a = start + index;
      const b = start + ((index + 1) % loop.length);
      curves.push({
        id: `${prefix}l${index + 1}`,
        type: "line",
        a,
        b,
        construction: false,
      });
      const dx = Math.abs(loop[index]!.x - loop[(index + 1) % loop.length]!.x);
      const dy = Math.abs(loop[index]!.y - loop[(index + 1) % loop.length]!.y);
      if (dy < 1e-6) {
        constraints.push({
          id: `k${constraints.length + 1}`,
          type: "horizontal",
          l: curves.length - 1,
        });
      } else if (dx < 1e-6) {
        constraints.push({
          id: `k${constraints.length + 1}`,
          type: "vertical",
          l: curves.length - 1,
        });
      }
    });
  };
  addRing(ring, "v", exprs);
  holes.forEach((hole, holeIndex) => {
    const cleaned = ringPoints(hole);
    if (cleaned.length >= 3) {
      addRing(cleaned, `h${holeIndex + 1}`, holeExprs[holeIndex]);
    }
  });
  return {
    points,
    curves,
    constraints,
    counters: {
      a: 0,
      corner: 0,
      k: constraints.length,
      l: curves.length,
      p: points.length - 1,
    },
  };
}

export function circleSketch(options: {
  cx: number;
  cy: number;
  radius: number;
  cxExpr?: string;
  cyExpr?: string;
  radiusParam?: string;
}): BuiltSketch {
  return {
    points: [
      { id: "origin", pos: [0, 0], fixed: true },
      {
        id: "c1.center",
        pos: [options.cx, options.cy],
        fixed: true,
        exprs: {
          x: options.cxExpr ?? String(options.cx),
          y: options.cyExpr ?? String(options.cy),
        },
      },
    ],
    curves: [
      {
        id: "c1",
        type: "circle",
        c: 1,
        construction: false,
      },
    ],
    constraints: [
      {
        id: "k1",
        type: "radius",
        c: 0,
        value: options.radius,
        ...(options.radiusParam ? { param: options.radiusParam } : {}),
      },
    ],
    counters: { a: 0, corner: 0, k: 1, l: 1, p: 1 },
  };
}

/** Floor-to-wall finger scoop profile with a quarter-circle fillet. */
export function scoopProfileSketch(options: {
  wall: number;
  floor: number;
  into: number;
  radius: number;
  /** YZ sketches use world Y/Z. XZ sketches use world X and −Z. */
  axis: "yz" | "xz";
}): BuiltSketch {
  const eps = 0.08;
  const yWall = options.wall;
  const zFloor = options.floor;
  const into = options.into;
  const radius = options.radius;
  const ySolid = yWall - into * eps;
  const arcFloor = yWall + into * radius;
  const arcWall = zFloor + radius;
  const arcMid = {
    along: yWall + into * radius * (1 - Math.SQRT1_2),
    z: zFloor + radius * (1 - Math.SQRT1_2),
  };
  const map = (along: number, z: number): Vec2 =>
    options.axis === "yz" ? { x: along, y: z } : { x: along, y: -z };
  const p1 = map(ySolid, zFloor - eps);
  const p2 = map(arcFloor, zFloor - eps);
  const p3 = map(arcFloor, zFloor);
  const p4 = map(yWall, arcWall);
  const p5 = map(ySolid, arcWall);
  // Foundry's three-point arc uses this mid, whose circle is centered on the
  // cavity-side corner rather than the wall-floor corner.
  const center = map(arcFloor, arcWall);
  const mid = map(arcMid.along, arcMid.z);
  const angle = (point: Vec2) =>
    Math.atan2(point.y - center.y, point.x - center.x);
  const ccw = (from: number, to: number) => {
    let delta = to - from;
    while (delta < 0) {
      delta += Math.PI * 2;
    }
    while (delta >= Math.PI * 2) {
      delta -= Math.PI * 2;
    }
    return delta;
  };
  const shortFromP3 =
    ccw(angle(p3), angle(mid)) <= ccw(angle(p3), angle(p4)) + 1e-6;
  return {
    points: [
      { id: "origin", pos: [0, 0], fixed: true },
      { id: "p1", pos: [p1.x, p1.y], fixed: true, exprs: { x: `${p1.x}`, y: `${p1.y}` } },
      { id: "p2", pos: [p2.x, p2.y], fixed: true, exprs: { x: `${p2.x}`, y: `${p2.y}` } },
      { id: "p3", pos: [p3.x, p3.y], fixed: true, exprs: { x: `${p3.x}`, y: `${p3.y}` } },
      { id: "a1.center", pos: [center.x, center.y], fixed: true, exprs: { x: `${center.x}`, y: `${center.y}` } },
      { id: "p4", pos: [p4.x, p4.y], fixed: true, exprs: { x: `${p4.x}`, y: `${p4.y}` } },
      { id: "p5", pos: [p5.x, p5.y], fixed: true, exprs: { x: `${p5.x}`, y: `${p5.y}` } },
      { id: "a1.mid", pos: [mid.x, mid.y], fixed: true, exprs: { x: `${mid.x}`, y: `${mid.y}` } },
    ],
    curves: [
      { id: "l1", type: "line", a: 1, b: 2, construction: false },
      { id: "l2", type: "line", a: 2, b: 3, construction: false },
      // SolidCraft arcs run counter-clockwise from a to b.
      {
        id: "a1",
        type: "arc",
        c: 4,
        a: shortFromP3 ? 3 : 5,
        b: shortFromP3 ? 5 : 3,
        construction: false,
      },
      { id: "l3", type: "line", a: 5, b: 6, construction: false },
      { id: "l4", type: "line", a: 6, b: 1, construction: false },
    ],
    constraints: [
      { id: "k1", type: "horizontal", l: 0 },
      { id: "k2", type: "vertical", l: 1 },
      {
        id: "k3",
        type: "radius",
        c: 2,
        value: radius,
        param: "ScoopR",
      },
    ],
    counters: { a: 1, corner: 0, k: 3, l: 4, p: 7 },
  };
}

/** Four-segment rounded rectangle matching Foundry STEP cavity rings. */
export function sampledRoundedRect(options: {
  cx: number;
  cy: number;
  width: number;
  depth: number;
  radius: number;
  segmentsPerCorner?: number;
}): Array<{ x: number; y: number }> {
  const segments = options.segmentsPerCorner ?? 4;
  const hw = options.width / 2;
  const hd = options.depth / 2;
  const r = Math.max(0, Math.min(options.radius, hw, hd));
  const corners = [
    { ox: hw - r, oy: hd - r, start: 0 },
    { ox: -(hw - r), oy: hd - r, start: Math.PI / 2 },
    { ox: -(hw - r), oy: -(hd - r), start: Math.PI },
    { ox: hw - r, oy: -(hd - r), start: (3 * Math.PI) / 2 },
  ];
  const points: Array<{ x: number; y: number }> = [];
  for (const corner of corners) {
    for (let s = 0; s <= segments; s += 1) {
      const t = corner.start + (s / segments) * (Math.PI / 2);
      points.push({
        x: options.cx + corner.ox + r * Math.cos(t),
        y: options.cy + corner.oy + r * Math.sin(t),
      });
    }
  }
  return points;
}

/** Constrained polygon of a Foundry 4-segment rounded rectangle. */
export function sampledRoundedRectSketch(options: {
  cx: number;
  cy: number;
  width: number;
  depth: number;
  radius: number;
}): BuiltSketch {
  return polygonSketch(sampledRoundedRect(options));
}

export function xyPlane(distance: string): unknown {
  return {
    type: "offset",
    base: { type: "origin", name: "XY" },
    distance,
  };
}

export function originPlane(name: "XY" | "YZ" | "XZ"): unknown {
  return { type: "origin", name };
}

export { ringPoints };
