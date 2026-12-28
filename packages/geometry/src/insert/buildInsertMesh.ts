import type {
  BinFrontSide,
  Feature,
  GridfinityProfile,
  LipDesign,
  StudioDocument,
  Tool,
  Transform2D,
  Vec2,
} from "@gridfinity-studio/document";
import {
  applyTransform2D,
  calibrationForTool,
  identityTransform2D,
  invertTransform2D,
  offsetPolygon,
  pointInPolygon,
  polygonBounds,
  toolOutlinesInWorld,
  transformPolygon,
} from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  INSERT_POCKET_DEPTH_DEFAULT_MM,
  FINGER_NOTCH_ARC_SEGMENTS,
  FINGER_NOTCH_DIAMETER_MM,
  TOP_TEXT_EXTRUDE_MM,
  TOP_TEXT_SIZE_DEFAULT_MM,
  cellCenterMm,
  clampTopTextSizeMm,
  fingerNotchDiameterMm,
  fingerNotchLengthMm,
  hasTopTextContent,
  isMeshTool,
  isTopText,
  magnetCentersInCell,
  normalizeMeshCutoutMode,
  sanitizeTopTextContent,
  topTextBoundsPoints,
  topTextGlyphContours,
} from "@gridfinity-studio/gridfinity";
import {
  addPolygonFace,
  addVerticalWalls,
  MeshBuilder,
  rectRingWithCornerRadii,
  roundedRectRing,
  type BuiltMesh,
} from "../baseplate/meshBuilder.js";
import { addVerticalWallsOnSides } from "./faces.js";
import { unionRings } from "./polygonBoolean.js";
import {
  ALL_LIP_SIDES,
  cornerRadiiForLipSides,
  hasAllLipSides,
  hasAnyLipSide,
  type LipSides,
} from "./lipSides.js";
import {
  lipProfileRing,
  roundedRectAtInset,
  stackingLipRingsAt,
} from "./stackingLip.js";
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

export type PocketRegion = {
  points: Vec2[];
  depthMm: number;
  role?: "pocket" | "fingerNotch";
  slot?: {
    transform: Transform2D;
    lengthMm: number;
    diameterMm: number;
  };
};

export type TopTextLabelRegion = {
  content: string;
  sizeMm: number;
  transform: Transform2D;
  /** Local AABB used for hit-testing / fallback. */
  bounds: Vec2[];
  /** Local glyph contours (outers + counter holes) for emboss. */
  glyphContours: Array<{ outer: Vec2[]; holes: Vec2[][] }>;
};

export type InsertMeshParams = {
  unitsX: number;
  unitsY: number;
  occupiedCells?: Array<{ col: number; row: number }>;
  heightUnits: number;
  profile: GridfinityProfile;
  magnets: boolean;
  /** M3 through-holes in each base cup (optionally under magnet pockets). */
  screws?: boolean;
  /** Interior 45° label ledge(s) on the chosen wall of each compartment. */
  labelSlot?: boolean;
  /** `tape12` (default) or swappable `printed` plate socket. */
  labelStyle?: import("@gridfinity-studio/document").BinLabelStyle;
  /** 0 = full side; positive = custom centered along-wall length (mm). */
  labelLengthMm?: number;
  /** Which side receives the label ledge / is treated as front. */
  frontSide?: BinFrontSide;
  /** Floor–wall finger scoop for easier part removal. */
  fingerScoop?: boolean;
  /** Wall that receives the scoop (defaults to opposite of frontSide). */
  fingerScoopSide?: BinFrontSide;
  /** 0 = full side; positive = custom along-wall length (mm). */
  fingerScoopLengthMm?: number;
  /** Along-wall offset from compartment center (mm). */
  fingerScoopOffsetMm?: number;
  /** Scoop fillet radius (mm). */
  fingerScoopRadiusMm?: number;
  /** True = Gridfinity tray with male bases. False = drop-in slab. */
  tray: boolean;
  wallThicknessMm: number;
  /** Divider wall thickness when compartmentsX/Y > 1. */
  interiorWallThicknessMm?: number;
  /** Compartment counts for open bins (ignored when tool pockets exist). */
  compartmentsX?: number;
  compartmentsY?: number;
  /** Top-scooped cavity floor for economical / lite bins. */
  binStyle?: import("@gridfinity-studio/document").BinStyle;
  pocketOffsetMm?: number;
  /** `"default"` adds the standard Gridfinity stacking lip on the rim. */
  lipDesign?: LipDesign;
  /**
   * Which outer edges get a stacking lip. Cut faces from a build-plate split
   * should be `false`. Defaults to all four sides.
   */
  lipSides?: LipSides;
  pockets: PocketRegion[];
  /** Raised rim labels fused onto the wall top. */
  topLabels?: TopTextLabelRegion[];
  /**
   * Imported 3D solids already offset and placed in bin space. Cut after
   * layout pockets. When present, suppresses the open-bin cavity fallback.
   */
  meshCutters?: import("replicad").Shape3D[];
  /**
   * When true, skip the open-bin interior cavity even if there are no layout
   * pockets (e.g. STL mesh tools that will be boolean-cut later).
   */
  suppressOpenBinCavity?: boolean;
};

function depthForOutline(tool: Tool, outlineIndex: number): number {
  const profile = tool.depthProfile;
  if (profile.kind === "constant") {
    return profile.depthMm;
  }
  if (profile.kind === "stepped") {
    const step = profile.steps.find((s) => s.outlineIndex === outlineIndex);
    if (step) {
      return step.depthMm;
    }
    const first = profile.steps[0];
    return first?.depthMm ?? 10;
  }
  return 10;
}

export function pocketsFromDocument(
  document: StudioDocument,
  bin: Extract<Feature, { kind: "binShell" }>,
): PocketRegion[] {
  const pockets: PocketRegion[] = [];
  const arrangement = document.arrangements.find(
    (a) => a.targetFeatureId === bin.id,
  ) ?? document.arrangements[0];

  for (const tool of document.tools) {
    if (isTopText(tool) || isMeshTool(tool)) {
      continue;
    }
    const placement = arrangement?.placements.find((p) => p.toolId === tool.id);
    const transform = placement?.transform ?? tool.transform;
    const clearance = tool.clearanceMm ?? 0;
    const outlines = toolOutlinesInWorld(
      tool,
      calibrationForTool(tool, document.calibrations),
    );
    const isNotch = tool.builtinShape === "fingerNotch";
    const scaleX = Math.abs(transform.scale.x || 1);
    const scaleY = Math.abs(transform.scale.y || 1);
    outlines.forEach((outline, index) => {
      const world = transformPolygon(outline, transform);
      pockets.push({
        points: offsetPolygon(world.points, clearance),
        depthMm: depthForOutline(tool, index),
        role: isNotch ? "fingerNotch" : "pocket",
        slot: isNotch
          ? {
              transform,
              lengthMm: fingerNotchLengthMm(outline.points) * scaleX,
              diameterMm: fingerNotchDiameterMm(outline.points) * scaleY,
            }
          : undefined,
      });
    });
  }
  return pockets;
}

/**
 * Layout silhouette pockets for mesh cutout tools in 2D mode.
 * Outlines already include clearance from addMeshToolCommand.
 * 3D-mode tools are cut via Manifold (STL) or B-rep cutters (STEP).
 */
export function meshPocketsFromDocument(
  document: StudioDocument,
  bin: Extract<Feature, { kind: "binShell" }>,
): PocketRegion[] {
  const pockets: PocketRegion[] = [];
  const arrangement =
    document.arrangements.find((a) => a.targetFeatureId === bin.id) ??
    document.arrangements[0];

  for (const tool of document.tools) {
    if (!isMeshTool(tool)) {
      continue;
    }
    if (normalizeMeshCutoutMode(tool.meshCutoutMode) !== "2d") {
      continue;
    }
    const placement =
      arrangement?.placements.find((p) => p.toolId === tool.id)?.transform ??
      tool.transform;
    const outline = tool.outlines[0];
    const points =
      outline && outline.points.length >= 3
        ? outline.points
        : tool.meshSilhouetteMm && tool.meshSilhouetteMm.length >= 3
          ? tool.meshSilhouetteMm
          : null;
    if (!points) {
      continue;
    }
    const world = transformPolygon({ id: `mesh-${tool.id}`, points }, placement);
    const burialExtra = Math.max(0, bin.pocketOffsetMm ?? 0);
    const baseDepth =
      tool.depthProfile?.kind === "constant"
        ? Math.max(0.5, tool.depthProfile.depthMm)
        : depthForOutline(tool, 0);
    pockets.push({
      points: world.points,
      depthMm: baseDepth + burialExtra,
      role: "pocket",
    });
  }
  return pockets;
}

export function topLabelsFromDocument(
  document: StudioDocument,
  bin: Extract<Feature, { kind: "binShell" }>,
): TopTextLabelRegion[] {
  const arrangement =
    document.arrangements.find((a) => a.targetFeatureId === bin.id) ??
    document.arrangements[0];
  const labels: TopTextLabelRegion[] = [];
  for (const tool of document.tools) {
    if (!isTopText(tool)) {
      continue;
    }
    const content = sanitizeTopTextContent(
      tool.topText?.content ?? tool.name,
    );
    if (!hasTopTextContent(content)) {
      continue;
    }
    const placement = arrangement?.placements.find((p) => p.toolId === tool.id);
    const transform = placement?.transform ?? tool.transform;
    const sizeMm = clampTopTextSizeMm(
      tool.topText?.sizeMm ?? TOP_TEXT_SIZE_DEFAULT_MM,
    );
    const bounds =
      tool.outlines[0]?.points.map((p) => ({ x: p.x, y: p.y })) ??
      topTextBoundsPoints(content, sizeMm);
    labels.push({
      content,
      sizeMm,
      transform,
      bounds,
      glyphContours: topTextGlyphContours(content, sizeMm),
    });
  }
  return labels;
}

function slotPoseFromRing(points: Vec2[]): {
  transform: Transform2D;
  lengthMm: number;
  diameterMm: number;
} {
  const bounds = polygonBounds(points);
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const alongX = width >= height;
  return {
    transform: {
      ...identityTransform2D(),
      translation: {
        x: (bounds.minX + bounds.maxX) / 2,
        y: (bounds.minY + bounds.maxY) / 2,
      },
      rotationDeg: alongX ? 0 : 90,
    },
    lengthMm: alongX ? width : height,
    diameterMm: alongX ? height : width,
  };
}

function mapSlotPoint(local: { x: number; y: number; z: number }, transform: Transform2D) {
  const xy = applyTransform2D({ x: local.x, y: local.y }, transform);
  return { x: xy.x, y: xy.y, z: local.z };
}

function xyInRings(x: number, y: number, rings: Vec2[][]): boolean {
  return rings.some((ring) => pointInPolygon({ x, y }, ring));
}

function segmentIntersectT(
  a1: Vec2,
  a2: Vec2,
  b1: Vec2,
  b2: Vec2,
): number | null {
  const rx = a2.x - a1.x;
  const ry = a2.y - a1.y;
  const sx = b2.x - b1.x;
  const sy = b2.y - b1.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) {
    return null;
  }
  const t = ((b1.x - a1.x) * sy - (b1.y - a1.y) * sx) / den;
  const u = ((b1.x - a1.x) * ry - (b1.y - a1.y) * rx) / den;
  if (t > 1e-8 && t < 1 - 1e-8 && u > 1e-8 && u < 1 - 1e-8) {
    return t;
  }
  return null;
}

function splitEdgeByNotch(
  a: Vec2,
  b: Vec2,
  notchRings: Vec2[][],
): Array<{ a: Vec2; b: Vec2; inside: boolean }> {
  const ts = [0, 1];
  for (const ring of notchRings) {
    for (let i = 0; i < ring.length; i += 1) {
      const t = segmentIntersectT(a, b, ring[i]!, ring[(i + 1) % ring.length]!);
      if (t != null) {
        ts.push(t);
      }
    }
  }
  ts.sort((x, y) => x - y);
  const unique: number[] = [];
  for (const t of ts) {
    if (unique.length === 0 || t - unique[unique.length - 1]! > 1e-8) {
      unique.push(t);
    }
  }
  const parts: Array<{ a: Vec2; b: Vec2; inside: boolean }> = [];
  for (let i = 0; i < unique.length - 1; i += 1) {
    const t0 = unique[i]!;
    const t1 = unique[i + 1]!;
    const midT = (t0 + t1) / 2;
    const mid = {
      x: a.x + (b.x - a.x) * midT,
      y: a.y + (b.y - a.y) * midT,
    };
    parts.push({
      a: { x: a.x + (b.x - a.x) * t0, y: a.y + (b.y - a.y) * t0 },
      b: { x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1 },
      inside: xyInRings(mid.x, mid.y, notchRings),
    });
  }
  return parts;
}

function addEdgeWall(
  mb: MeshBuilder,
  a: Vec2,
  b: Vec2,
  z0: number,
  z1: number,
): void {
  mb.addQuad(
    { x: a.x, y: a.y, z: z0 },
    { x: a.x, y: a.y, z: z1 },
    { x: b.x, y: b.y, z: z1 },
    { x: b.x, y: b.y, z: z0 },
  );
}

type NotchSlot = {
  points: Vec2[];
  slot: { transform: Transform2D; lengthMm: number; diameterMm: number };
};

/** Height of the U (half-pipe / hemisphere) at a world point. */
function troughSurfaceZ(
  world: Vec2,
  slot: { transform: Transform2D; lengthMm: number; diameterMm: number },
  troughFloorZ: number,
  radiusMm: number,
): number {
  const local = invertTransform2D(world, slot.transform);
  const diameter = Math.max(1, slot.diameterMm);
  const radius = Math.min(diameter / 2, Math.max(0.4, radiusMm));
  const length = Math.max(diameter, slot.lengthMm);
  const halfStraight = Math.max(0, length - diameter) / 2;
  const ax = Math.abs(local.x);
  const ay = Math.abs(local.y);
  const d = ax <= halfStraight ? ay : Math.hypot(ax - halfStraight, ay);
  const topZ = troughFloorZ + radius;
  if (d >= radius - 1e-9) {
    return topZ;
  }
  return troughFloorZ + radius - Math.sqrt(radius * radius - d * d);
}

function lerpVec2(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/**
 * Drop walls around the pocket. Outside the notch they go up to the groove
 * rim. Under the groove they follow the U so the tool outline sits under the
 * radius, without a face across the opening.
 */
function addPocketDropWalls(
  mb: MeshBuilder,
  ring: Vec2[],
  floorZ: number,
  notchFloorZ: number,
  troughTopZ: number,
  troughRadius: number,
  notches: NotchSlot[],
): void {
  const notchRings = notches.map((notch) => notch.points);
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    for (const part of splitEdgeByNotch(a, b, notchRings)) {
      if (!part.inside) {
        if (troughTopZ - floorZ < 0.05) {
          continue;
        }
        addEdgeWall(mb, part.a, part.b, floorZ, troughTopZ);
        continue;
      }
      const mid = lerpVec2(part.a, part.b, 0.5);
      const notch =
        notches.find((n) => pointInPolygon(mid, n.points)) ?? notches[0];
      if (!notch) {
        continue;
      }
      const len = Math.hypot(part.b.x - part.a.x, part.b.y - part.a.y);
      const steps = Math.max(2, Math.ceil(len));
      for (let s = 0; s < steps; s += 1) {
        const p0 = lerpVec2(part.a, part.b, s / steps);
        const p1 = lerpVec2(part.a, part.b, (s + 1) / steps);
        const z0 = troughSurfaceZ(p0, notch.slot, notchFloorZ, troughRadius);
        const z1 = troughSurfaceZ(p1, notch.slot, notchFloorZ, troughRadius);
        mb.addQuad(
          { x: p0.x, y: p0.y, z: floorZ },
          { x: p0.x, y: p0.y, z: z0 },
          { x: p1.x, y: p1.y, z: z1 },
          { x: p1.x, y: p1.y, z: floorZ },
        );
      }
    }
  }
}

/** U-trough: half-pipe along the slot with hemispherical ends, only outside tool pockets. */
function addFingerNotchTrough(
  mb: MeshBuilder,
  slot: { transform: Transform2D; lengthMm: number; diameterMm: number },
  floorZ: number,
  radiusMm: number,
  clipPockets: Vec2[][],
): void {
  const diameter = Math.max(1, slot.diameterMm);
  const radius = Math.min(diameter / 2, Math.max(0.4, radiusMm));
  const length = Math.max(diameter, slot.lengthMm);
  const halfStraight = Math.max(0, length - diameter) / 2;
  const steps = Math.max(8, Math.round(FINGER_NOTCH_ARC_SEGMENTS));
  const centerlineInPocket = (x: number) => {
    const p = mapSlotPoint({ x, y: 0, z: floorZ }, slot.transform);
    return xyInRings(p.x, p.y, clipPockets);
  };
  const keepQuad = (
    a: { x: number; y: number; z: number },
    b: { x: number; y: number; z: number },
    c: { x: number; y: number; z: number },
    d: { x: number; y: number; z: number },
  ) => {
    if (clipPockets.length === 0) {
      mb.addQuad(a, b, c, d);
      return;
    }
    const pts = [a, b, c, d];
    if (pts.some((p) => !xyInRings(p.x, p.y, clipPockets))) {
      mb.addQuad(a, b, c, d);
    }
  };
  const troughPoint = (x: number, angle: number) =>
    mapSlotPoint(
      {
        x,
        y: radius * Math.sin(angle),
        z: floorZ + radius * (1 - Math.cos(angle)),
      },
      slot.transform,
    );
  const xSlices = Math.max(8, Math.round(length));
  for (let s = 0; s < xSlices; s += 1) {
    const x0 = -halfStraight + (s * 2 * halfStraight) / Math.max(1, xSlices);
    const x1 = -halfStraight + ((s + 1) * 2 * halfStraight) / Math.max(1, xSlices);
    if (centerlineInPocket(x0) && centerlineInPocket(x1)) {
      continue;
    }
    for (let i = 0; i < steps; i += 1) {
      const a0 = -Math.PI / 2 + (i * Math.PI) / steps;
      const a1 = -Math.PI / 2 + ((i + 1) * Math.PI) / steps;
      keepQuad(
        troughPoint(x0, a0),
        troughPoint(x1, a0),
        troughPoint(x1, a1),
        troughPoint(x0, a1),
      );
    }
  }
  const spherePoint = (end: 1 | -1, phi: number, theta: number) =>
    mapSlotPoint(
      {
        x: end * halfStraight + radius * Math.sin(phi) * Math.cos(theta),
        y: radius * Math.sin(phi) * Math.sin(theta),
        z: floorZ + radius * (1 - Math.cos(phi)),
      },
      slot.transform,
    );
  for (const end of [1, -1] as const) {
    const theta0 = end === 1 ? -Math.PI / 2 : Math.PI / 2;
    const theta1 = end === 1 ? Math.PI / 2 : (3 * Math.PI) / 2;
    for (let i = 0; i < steps; i += 1) {
      const p0 = (i * (Math.PI / 2)) / steps;
      const p1 = ((i + 1) * (Math.PI / 2)) / steps;
      for (let j = 0; j < steps; j += 1) {
        const t0 = theta0 + (j * (theta1 - theta0)) / steps;
        const t1 = theta0 + ((j + 1) * (theta1 - theta0)) / steps;
        keepQuad(
          spherePoint(end, p0, end === 1 ? t0 : t1),
          spherePoint(end, p0, end === 1 ? t1 : t0),
          spherePoint(end, p1, end === 1 ? t1 : t0),
          spherePoint(end, p1, end === 1 ? t0 : t1),
        );
      }
    }
  }
}

function addFingerScoopMesh(mb: MeshBuilder, scoop: FingerScoopSpec): void {
  const R = Math.max(0.6, scoop.radiusMm);
  const length = Math.max(0.4, scoop.along1 - scoop.along0);
  const steps = 12;
  const xSlices = Math.max(8, Math.round(length / 2));
  const into = scoop.intoSign;
  const yWall = scoop.wallPos;
  const zFloor = scoop.floorZ;

  // Extruded quarter-cylinder fillet surface (cavity-facing).
  // θ=0 on the floor, θ=π/2 on the wall; center at (wall+into·R, floor+R).
  const pointAt = (along: number, theta: number) => {
    const intoPos = yWall + into * R * (1 - Math.sin(theta));
    const z = zFloor + R * (1 - Math.cos(theta));
    if (scoop.side === "south" || scoop.side === "north") {
      return { x: along, y: intoPos, z };
    }
    return { x: intoPos, y: along, z };
  };

  for (let s = 0; s < xSlices; s += 1) {
    const a0 = scoop.along0 + (s * length) / xSlices;
    const a1 = scoop.along0 + ((s + 1) * length) / xSlices;
    for (let i = 0; i < steps; i += 1) {
      const t0 = (i * Math.PI) / 2 / steps;
      const t1 = ((i + 1) * Math.PI) / 2 / steps;
      // Inward-facing (toward cavity center).
      mb.addQuad(pointAt(a0, t0), pointAt(a0, t1), pointAt(a1, t1), pointAt(a1, t0));
    }
  }

  // End caps: pie between the sharp corner and the arc.
  for (const along of [scoop.along0, scoop.along1]) {
    const c =
      scoop.side === "south" || scoop.side === "north"
        ? { x: along, y: yWall, z: zFloor }
        : { x: yWall, y: along, z: zFloor };
    for (let i = 0; i < steps; i += 1) {
      const t0 = (i * Math.PI) / 2 / steps;
      const t1 = ((i + 1) * Math.PI) / 2 / steps;
      const a = pointAt(along, t0);
      const b = pointAt(along, t1);
      if (along === scoop.along0) {
        mb.addTriangle(c, b, a);
      } else {
        mb.addTriangle(c, a, b);
      }
    }
  }
}

function addLabelLedgeMesh(mb: MeshBuilder, ledge: LabelLedgeSpec): void {
  const { along0, along1, wallPos, tipPos, zTop, zFlatBottom, zWedgeBottom } =
    ledge;
  const a0 = along0;
  const a1 = along1;
  const slot = ledge.plateSlot;
  // Cross-section: wall→tip at top, tip drops by thickness, then 45° back to wall.
  if (ledge.side === "south" || ledge.side === "north") {
    const yWall = wallPos;
    const yTip = tipPos;
    const p = {
      w0t: { x: a0, y: yWall, z: zTop },
      w1t: { x: a1, y: yWall, z: zTop },
      t0t: { x: a0, y: yTip, z: zTop },
      t1t: { x: a1, y: yTip, z: zTop },
      t0f: { x: a0, y: yTip, z: zFlatBottom },
      t1f: { x: a1, y: yTip, z: zFlatBottom },
      w0b: { x: a0, y: yWall, z: zWedgeBottom },
      w1b: { x: a1, y: yWall, z: zWedgeBottom },
    };
    if (slot) {
      const along = Math.max(0.4, slot.along1 - slot.along0);
      const depth = Math.max(0.4, Math.abs(slot.tipPos - slot.wallPos));
      const hole = roundedRectRing(
        (slot.along0 + slot.along1) / 2,
        (slot.wallPos + slot.tipPos) / 2,
        along,
        depth,
        slot.cornerRadiusMm,
        0,
        4,
      ).map((p) => ({ x: p.x, y: p.y }));
      addPolygonFace(
        mb,
        [
          { x: a0, y: yWall },
          { x: a1, y: yWall },
          { x: a1, y: yTip },
          { x: a0, y: yTip },
        ],
        zTop,
        [hole],
        true,
      );
      addVerticalWalls(mb, hole, slot.zBottom, zTop, true);
      addPolygonFace(mb, hole, slot.zBottom, [], true);
    } else {
      mb.addQuad(p.w0t, p.t0t, p.t1t, p.w1t);
    }
    mb.addQuad(p.t0t, p.t0f, p.t1f, p.t1t);
    mb.addQuad(p.t0f, p.w0b, p.w1b, p.t1f);
    mb.addQuad(p.w0t, p.w1t, p.w1b, p.w0b);
    mb.addQuad(p.w0t, p.w0b, p.t0f, p.t0t);
    mb.addQuad(p.w1t, p.t1t, p.t1f, p.w1b);
  } else {
    const xWall = wallPos;
    const xTip = tipPos;
    const p = {
      w0t: { x: xWall, y: a0, z: zTop },
      w1t: { x: xWall, y: a1, z: zTop },
      t0t: { x: xTip, y: a0, z: zTop },
      t1t: { x: xTip, y: a1, z: zTop },
      t0f: { x: xTip, y: a0, z: zFlatBottom },
      t1f: { x: xTip, y: a1, z: zFlatBottom },
      w0b: { x: xWall, y: a0, z: zWedgeBottom },
      w1b: { x: xWall, y: a1, z: zWedgeBottom },
    };
    if (slot) {
      const along = Math.max(0.4, slot.along1 - slot.along0);
      const depth = Math.max(0.4, Math.abs(slot.tipPos - slot.wallPos));
      const hole = roundedRectRing(
        (slot.wallPos + slot.tipPos) / 2,
        (slot.along0 + slot.along1) / 2,
        depth,
        along,
        slot.cornerRadiusMm,
        0,
        4,
      ).map((p) => ({ x: p.x, y: p.y }));
      addPolygonFace(
        mb,
        [
          { x: xWall, y: a0 },
          { x: xTip, y: a0 },
          { x: xTip, y: a1 },
          { x: xWall, y: a1 },
        ],
        zTop,
        [hole],
        true,
      );
      addVerticalWalls(mb, hole, slot.zBottom, zTop, true);
      addPolygonFace(mb, hole, slot.zBottom, [], true);
    } else {
      mb.addQuad(p.w0t, p.t0t, p.t1t, p.w1t);
    }
    mb.addQuad(p.t0t, p.t0f, p.t1f, p.t1t);
    mb.addQuad(p.t0f, p.w0b, p.w1b, p.t1f);
    mb.addQuad(p.w0t, p.w1t, p.w1b, p.w0b);
    mb.addQuad(p.w0t, p.w0b, p.t0f, p.t0t);
    mb.addQuad(p.w1t, p.t1t, p.t1f, p.w1b);
  }
}

export function buildInsertMesh(params: InsertMeshParams): BuiltMesh {
  const { unitsX, unitsY, profile, magnets, tray } = params;
  const screws = params.screws === true;
  const stack = binFloorStack(params);
  const {
    widthMm,
    depthMm,
    cavityTopZ,
    baseZ,
    floorMin,
    radius,
  } = stack;
  const lipDesign = params.lipDesign ?? "none";
  const lipSides = params.lipSides ?? ALL_LIP_SIDES;
  const lipOnAllSides = hasAllLipSides(lipSides);
  const corners = cornerRadiiForLipSides(lipSides, radius);
  const irregular = !binIsFullRectangle(params);
  const rim = irregular
    ? binOuterRing(params, widthMm, depthMm, radius, lipSides)
    : (
        lipOnAllSides
          ? roundedRectRing(widthMm / 2, depthMm / 2, widthMm, depthMm, radius, 0, 4)
          : rectRingWithCornerRadii(
              widthMm / 2,
              depthMm / 2,
              widthMm,
              depthMm,
              corners,
              0,
              4,
            )
      ).map((p) => ({ x: p.x, y: p.y }));

  const mb = new MeshBuilder();

  if (tray) {
    const pitch = profile.gridSizeMm;
    const cupBottom = pitch - 2 * (GRIDFINITY.socketBigTaperMm + GRIDFINITY.binClearanceMm / 2);
    const cupTop = pitch - GRIDFINITY.binClearanceMm;
    for (let col = 0; col < unitsX; col += 1) {
      for (let row = 0; row < unitsY; row += 1) {
        if (!binHasCell(params, col, row)) {
          continue;
        }
        const c = cellCenterMm(col, row, profile);
        const cx = c.x - GRIDFINITY.binClearanceMm / 2;
        const cy = c.y - GRIDFINITY.binClearanceMm / 2;
        const bottom = roundedRectRing(
          cx,
          cy,
          cupBottom,
          cupBottom,
          Math.max(GRIDFINITY.socketCornerRadiusMm - GRIDFINITY.socketBigTaperMm, 0.8),
          0,
          4,
        );
        const top = roundedRectRing(
          cx,
          cy,
          cupTop,
          cupTop,
          GRIDFINITY.socketCornerRadiusMm,
          baseZ,
          4,
        );
        mb.addLoftClosed(bottom, top, false);
        const magnetHoles =
          magnets
            ? magnetCentersInCell(profile).map((m) => {
                const hole = roundedRectRing(
                  cx + m.x,
                  cy + m.y,
                  profile.magnetDiameterMm,
                  profile.magnetDiameterMm,
                  profile.magnetDiameterMm / 2,
                  0,
                  6,
                );
                return hole.map((p) => ({ x: p.x, y: p.y }));
              })
            : [];
        const screwHoles =
          screws && !magnets
            ? magnetCentersInCell(profile).map((m) => {
                const hole = roundedRectRing(
                  cx + m.x,
                  cy + m.y,
                  GRIDFINITY.screwDiameterMm,
                  GRIDFINITY.screwDiameterMm,
                  GRIDFINITY.screwDiameterMm / 2,
                  0,
                  6,
                );
                return hole.map((p) => ({ x: p.x, y: p.y }));
              })
            : [];
        addPolygonFace(
          mb,
          bottom.map((p) => ({ x: p.x, y: p.y })),
          0,
          magnets ? magnetHoles : screwHoles,
          false,
        );
        if (magnets) {
          for (const m of magnetCentersInCell(profile)) {
            const hole = roundedRectRing(
              cx + m.x,
              cy + m.y,
              profile.magnetDiameterMm,
              profile.magnetDiameterMm,
              profile.magnetDiameterMm / 2,
              0,
              6,
            ).map((p) => ({ x: p.x, y: p.y }));
            addVerticalWalls(mb, hole, 0, profile.magnetDepthMm, true);
            if (screws) {
              const screw = roundedRectRing(
                cx + m.x,
                cy + m.y,
                GRIDFINITY.screwDiameterMm,
                GRIDFINITY.screwDiameterMm,
                GRIDFINITY.screwDiameterMm / 2,
                0,
                6,
              ).map((p) => ({ x: p.x, y: p.y }));
              addPolygonFace(mb, hole, profile.magnetDepthMm, [screw], true);
              addVerticalWalls(mb, screw, 0, profile.magnetDepthMm, true);
            } else {
              addPolygonFace(mb, hole, profile.magnetDepthMm, [], true);
            }
          }
        } else if (screws) {
          for (const m of magnetCentersInCell(profile)) {
            const screw = roundedRectRing(
              cx + m.x,
              cy + m.y,
              GRIDFINITY.screwDiameterMm,
              GRIDFINITY.screwDiameterMm,
              GRIDFINITY.screwDiameterMm / 2,
              0,
              6,
            ).map((p) => ({ x: p.x, y: p.y }));
            addVerticalWalls(mb, screw, 0, baseZ, true);
          }
        }
      }
    }
    addVerticalWalls(mb, rim, 0, baseZ, false);
  }

  const deepestFloor =
    stack.binStyle === "lightweight" ? stack.scoopFloorZ : floorMin;
  const pockets = pocketsWithOpenBinCavity(params)
    .filter((p) => p.points.length >= 3)
    .map((p) => ({
      ...p,
      depthMm: Math.min(
        Math.max(p.depthMm, 0.4),
        Math.max(0.4, cavityTopZ - deepestFloor),
      ),
    }));
  const layoutPockets = pockets.filter((p) => p.role !== "fingerNotch");
  const notchPockets = pockets.filter((p) => p.role === "fingerNotch");
  const liteScoops = lightweightScoopSpecs(params, stack);
  const topLabels = params.topLabels ?? [];
  const hasTopText = topLabels.length > 0;
  const lipBaseZ =
    cavityTopZ + (hasTopText ? TOP_TEXT_EXTRUDE_MM : 0);
  const lipPeakZ = lipBaseZ + GRIDFINITY.stackingLipHeightMm;

  addVerticalWalls(mb, rim, baseZ, cavityTopZ, false);

  const buildLip = lipDesign === "default" && hasAnyLipSide(lipSides);
  const topHoles = pockets.map((p) => p.points);

  if (buildLip) {
    // Outer walls climb through any text raise and the full lip height.
    if (lipOnAllSides || irregular) {
      addVerticalWalls(mb, rim, cavityTopZ, lipPeakZ, false);
    } else {
      addVerticalWallsOnSides(
        mb,
        rim,
        cavityTopZ,
        lipPeakZ,
        widthMm,
        depthMm,
        lipSides,
        false,
      );
    }
    // When the lip is raised for top text, add the inner collar wall so the
    // raise is a connected ring rather than a floating outer fence.
    if (lipBaseZ > cavityTopZ + 1e-6) {
      const collarInset = Math.max(0.6, stack.wallThicknessMm);
      const innerRim = irregular
        ? binInsetRing(rim, collarInset)
        : lipOnAllSides
          ? roundedRectAtInset(widthMm, depthMm, radius, collarInset, 0).map(
              (p) => ({ x: p.x, y: p.y }),
            )
          : lipProfileRing(
              widthMm,
              depthMm,
              lipSides,
              radius,
              collarInset,
              0,
            ).map((p) => ({ x: p.x, y: p.y }));
      addVerticalWalls(mb, innerRim, cavityTopZ, lipBaseZ, true);
      addPolygonFace(mb, rim, lipBaseZ, [innerRim], false);
    }
    const lipRings = stackingLipRingsAt(lipBaseZ).map((level) =>
      irregular
        ? binInsetRing(rim, level.insetMm).map((p) => ({
            x: p.x,
            y: p.y,
            z: level.zMm,
          }))
        : lipOnAllSides
          ? roundedRectAtInset(widthMm, depthMm, radius, level.insetMm, level.zMm)
          : lipProfileRing(
              widthMm,
              depthMm,
              lipSides,
              radius,
              level.insetMm,
              level.zMm,
            ),
    );
    for (let i = 0; i < lipRings.length - 1; i += 1) {
      if (lipOnAllSides || irregular) {
        mb.addLoftClosed(lipRings[i]!, lipRings[i + 1]!, true);
      } else {
        mb.addLoftClosedOnSides(
          lipRings[i]!,
          lipRings[i + 1]!,
          widthMm,
          depthMm,
          lipSides,
          true,
        );
      }
    }
    // Full lip: top face follows the lip opening. Partial lip: extend to the
    // outer rim on cut faces so those edges stay flat.
    const topOuter = lipOnAllSides || irregular
      ? lipRings[0]!.map((p) => ({ x: p.x, y: p.y }))
      : rim;
    if (notchPockets.length === 0) {
      addPolygonFace(mb, topOuter, cavityTopZ, topHoles, true);
    } else {
      addPolygonFace(mb, topOuter, cavityTopZ, unionRings(topHoles), true);
    }
  } else if (notchPockets.length === 0) {
    addPolygonFace(mb, rim, cavityTopZ, topHoles, true);
  } else {
    addPolygonFace(mb, rim, cavityTopZ, unionRings(topHoles), true);
  }

  for (const label of topLabels) {
    const contours =
      label.glyphContours.length > 0
        ? label.glyphContours
        : [{ outer: label.bounds, holes: [] as Vec2[][] }];
    const textTop = cavityTopZ + TOP_TEXT_EXTRUDE_MM;
    for (const contour of contours) {
      if (contour.outer.length < 3) {
        continue;
      }
      const outer = contour.outer.map((p) =>
        applyTransform2D(p, label.transform),
      );
      const holes = contour.holes
        .filter((h) => h.length >= 3)
        .map((h) => h.map((p) => applyTransform2D(p, label.transform)));
      addVerticalWalls(mb, outer, cavityTopZ, textTop, false);
      for (const hole of holes) {
        addVerticalWalls(mb, hole, cavityTopZ, textTop, true);
      }
      addPolygonFace(mb, outer, textTop, holes, false);
      addPolygonFace(mb, outer, cavityTopZ, holes, true);
    }
  }

  if (!tray) {
    addPolygonFace(mb, rim, 0, [], false);
  } else {
    addPolygonFace(mb, rim, baseZ, [], true);
  }

  const scoops =
    params.fingerScoop === true ? fingerScoopSpecs(params, stack) : [];

  if (params.labelSlot === true) {
    for (const ledge of labelLedgeSpecs(params, stack)) {
      addLabelLedgeMesh(mb, ledge);
    }
  }

  if (notchPockets.length === 0) {
    for (const pocket of pockets) {
      const floorZ = cavityTopZ - pocket.depthMm;
      const scoopHoles = liteScoops
        .filter((scoop) => pointInPolygon(
          {
            x: scoop.topPoints.reduce((s, p) => s + p.x, 0) / scoop.topPoints.length,
            y: scoop.topPoints.reduce((s, p) => s + p.y, 0) / scoop.topPoints.length,
          },
          pocket.points,
        ))
        .map((scoop) => scoop.topPoints);
      addVerticalWalls(mb, pocket.points, floorZ, cavityTopZ, true);
      addPolygonFace(mb, pocket.points, floorZ, scoopHoles, true);
    }
    for (const scoop of liteScoops) {
      mb.addLoftClosed(scoop.bottomRing, scoop.topRing, true);
      addPolygonFace(mb, scoop.bottomPoints, scoop.scoopZ, [], true);
    }
    for (const scoop of scoops) {
      addFingerScoopMesh(mb, scoop);
    }
    return mb.build();
  }

  const layoutDepth =
    layoutPockets.length > 0
      ? Math.max(...layoutPockets.map((p) => p.depthMm))
      : INSERT_POCKET_DEPTH_DEFAULT_MM;
  const layoutFloorZ = cavityTopZ - layoutDepth;
  const troughTopZ = Math.min(
    ...notchPockets.map((notch) => {
      const depth = Math.max(0.4, notch.depthMm);
      const radius = Math.min(
        (notch.slot?.diameterMm ?? FINGER_NOTCH_DIAMETER_MM) / 2,
        depth,
      );
      return cavityTopZ - depth + radius;
    }),
  );
  const troughHoles = unionRings(pockets.map((p) => p.points));
  for (const hole of troughHoles) {
    addVerticalWalls(mb, hole, troughTopZ, cavityTopZ, true);
  }
  const pocketRings = layoutPockets.map((pocket) => pocket.points);
  for (const notch of notchPockets) {
    const slot = notch.slot ?? slotPoseFromRing(notch.points);
    const depth = Math.max(0.4, notch.depthMm);
    const radius = Math.min(slot.diameterMm / 2, depth);
    addFingerNotchTrough(mb, slot, cavityTopZ - depth, radius, pocketRings);
  }
  for (const pocket of layoutPockets) {
    addPocketDropWalls(
      mb,
      pocket.points,
      layoutFloorZ,
      Math.min(...notchPockets.map((n) => cavityTopZ - Math.max(0.4, n.depthMm))),
      troughTopZ,
      Math.max(
        ...notchPockets.map(
          (n) => (n.slot?.diameterMm ?? FINGER_NOTCH_DIAMETER_MM) / 2,
        ),
      ),
      notchPockets.map((notch) => ({
        points: notch.points,
        slot: notch.slot ?? slotPoseFromRing(notch.points),
      })),
    );
    addPolygonFace(mb, pocket.points, layoutFloorZ, [], true);
  }

  return mb.build();
}
