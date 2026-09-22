import * as THREE from "three";

export type ViewId =
  | "front"
  | "back"
  | "left"
  | "right"
  | "top"
  | "bottom"
  | "iso-front-right"
  | "iso-front-left"
  | "iso-back-right"
  | "iso-back-left";

export type ViewPreset = {
  id: ViewId;
  label: string;
  group: "standard" | "isometric";
  direction: readonly [number, number, number];
  up: readonly [number, number, number];
};

export const VIEW_PRESETS: ViewPreset[] = [
  { id: "front", label: "Front", group: "standard", direction: [0, -1, 0], up: [0, 0, 1] },
  { id: "back", label: "Back", group: "standard", direction: [0, 1, 0], up: [0, 0, 1] },
  { id: "left", label: "Left", group: "standard", direction: [-1, 0, 0], up: [0, 0, 1] },
  { id: "right", label: "Right", group: "standard", direction: [1, 0, 0], up: [0, 0, 1] },
  { id: "top", label: "Top", group: "standard", direction: [0, 0, 1], up: [0, 1, 0] },
  { id: "bottom", label: "Bottom", group: "standard", direction: [0, 0, -1], up: [0, -1, 0] },
  {
    id: "iso-front-right",
    label: "Isometric",
    group: "isometric",
    direction: [1, -1, 1],
    up: [0, 0, 1],
  },
  {
    id: "iso-front-left",
    label: "Front Left",
    group: "isometric",
    direction: [-1, -1, 1],
    up: [0, 0, 1],
  },
  {
    id: "iso-back-right",
    label: "Back Right",
    group: "isometric",
    direction: [1, 1, 1],
    up: [0, 0, 1],
  },
  {
    id: "iso-back-left",
    label: "Back Left",
    group: "isometric",
    direction: [-1, 1, 1],
    up: [0, 0, 1],
  },
];

export const STANDARD_VIEWS = VIEW_PRESETS.filter((view) => view.group === "standard");
export const ISOMETRIC_VIEWS = VIEW_PRESETS.filter((view) => view.group === "isometric");
export const HOME_VIEW_ID: ViewId = "iso-front-right";

export type ViewCommand =
  | { nonce: number; type: "home" }
  | { nonce: number; type: "preset"; viewId: ViewId };

export type CameraOrientationState = {
  quaternion: THREE.Quaternion;
  direction: THREE.Vector3;
};

export type AxisProjection = {
  axis: "x" | "y" | "z";
  x: number;
  y: number;
  depth: number;
};

export type AxisPart = {
  axis: "x" | "y" | "z";
  sign: 1 | -1;
  x: number;
  y: number;
  depth: number;
};

const AXIS_VIEWS: Record<"x" | "y" | "z", { positive: ViewId; negative: ViewId }> = {
  x: { positive: "right", negative: "left" },
  y: { positive: "back", negative: "front" },
  z: { positive: "top", negative: "bottom" },
};

export function getViewPreset(viewId: ViewId): ViewPreset {
  const preset = VIEW_PRESETS.find((view) => view.id === viewId);
  if (!preset) {
    throw new Error(`Unknown view: ${viewId}`);
  }
  return preset;
}

export function cameraPoseForView(
  viewId: ViewId,
  target: THREE.Vector3,
  distance: number,
): { position: THREE.Vector3; up: THREE.Vector3 } {
  const preset = getViewPreset(viewId);
  const direction = new THREE.Vector3(
    preset.direction[0],
    preset.direction[1],
    preset.direction[2],
  ).normalize();
  return {
    position: target.clone().addScaledVector(direction, distance),
    up: new THREE.Vector3(preset.up[0], preset.up[1], preset.up[2]),
  };
}

export function cameraQuaternionLookingAt(
  position: THREE.Vector3,
  target: THREE.Vector3,
  up: THREE.Vector3,
): THREE.Quaternion {
  const matrix = new THREE.Matrix4();
  matrix.lookAt(position, target, up);
  return new THREE.Quaternion().setFromRotationMatrix(matrix);
}

export function projectWorldAxes(quaternion: THREE.Quaternion): AxisProjection[] {
  const inverse = quaternion.clone().invert();
  return [
    { axis: "x" as const, vector: new THREE.Vector3(1, 0, 0) },
    { axis: "y" as const, vector: new THREE.Vector3(0, 1, 0) },
    { axis: "z" as const, vector: new THREE.Vector3(0, 0, 1) },
  ].map(({ axis, vector }) => {
    vector.applyQuaternion(inverse);
    return { axis, x: vector.x, y: vector.y, depth: vector.z };
  });
}

export function orderedAxisParts(projections: AxisProjection[]): AxisPart[] {
  const parts: AxisPart[] = projections.flatMap((projection) => [
    {
      axis: projection.axis,
      sign: -1,
      x: -projection.x,
      y: -projection.y,
      depth: -projection.depth,
    },
    {
      axis: projection.axis,
      sign: 1,
      x: projection.x,
      y: projection.y,
      depth: projection.depth,
    },
  ]);
  parts.sort((a, b) => a.depth - b.depth);
  return parts;
}

export type CubeFaceId = "front" | "back" | "left" | "right" | "top" | "bottom";

export type CubeIconFace = {
  id: string;
  fill: string;
  points: string;
  highlighted: boolean;
  facing: boolean;
  opacity: number;
};

const ICON_FILL = {
  cube: "var(--cube-face)",
  highlight: "var(--accent)",
};

const CUBE_SIDES: { id: CubeFaceId; normal: THREE.Vector3 }[] = [
  { id: "right", normal: new THREE.Vector3(1, 0, 0) },
  { id: "left", normal: new THREE.Vector3(-1, 0, 0) },
  { id: "back", normal: new THREE.Vector3(0, 1, 0) },
  { id: "front", normal: new THREE.Vector3(0, -1, 0) },
  { id: "top", normal: new THREE.Vector3(0, 0, 1) },
  { id: "bottom", normal: new THREE.Vector3(0, 0, -1) },
];

const ISO_HIGHLIGHTS: Record<
  "iso-front-right" | "iso-front-left" | "iso-back-right" | "iso-back-left",
  CubeFaceId[]
> = {
  "iso-front-right": ["front", "right", "top"],
  "iso-front-left": ["front", "left", "top"],
  "iso-back-right": ["back", "right", "top"],
  "iso-back-left": ["back", "left", "top"],
};

function pointOnSide(
  side: CubeFaceId,
  u: number,
  v: number,
  plane: number,
): THREE.Vector3 {
  switch (side) {
    case "top":
      return new THREE.Vector3(u, v, plane);
    case "bottom":
      return new THREE.Vector3(u, v, -plane);
    case "front":
      return new THREE.Vector3(u, -plane, v);
    case "back":
      return new THREE.Vector3(u, plane, v);
    case "right":
      return new THREE.Vector3(plane, u, v);
    case "left":
      return new THREE.Vector3(-plane, u, v);
  }
}

function squareOnSide(side: CubeFaceId): THREE.Vector3[] {
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([u, v]) => pointOnSide(side, u, v, 1));
}

function highlightedSides(viewId: ViewId): Set<CubeFaceId> {
  if (viewId in ISO_HIGHLIGHTS) {
    return new Set(ISO_HIGHLIGHTS[viewId as keyof typeof ISO_HIGHLIGHTS]);
  }
  return new Set([viewId as CubeFaceId]);
}

function faceStyle(
  highlighted: boolean,
  facing: boolean,
): { fill: string; opacity: number } {
  if (highlighted) {
    return { fill: ICON_FILL.highlight, opacity: facing ? 1 : 0.9 };
  }
  return { fill: ICON_FILL.cube, opacity: facing ? 0.4 : 0.08 };
}

export function viewCubeIconFaces(
  viewId: ViewId,
  size = 48,
  pad = 4,
): CubeIconFace[] {
  const pose = cameraPoseForView(HOME_VIEW_ID, new THREE.Vector3(), 8);
  const inverse = cameraQuaternionLookingAt(
    pose.position,
    new THREE.Vector3(),
    pose.up,
  ).invert();
  const selected = highlightedSides(viewId);

  const projected = CUBE_SIDES.map((side) => {
    const normal = side.normal.clone().applyQuaternion(inverse);
    const facing = normal.z > 0.02;
    const points = squareOnSide(side.id).map((corner) => {
      const vector = corner.applyQuaternion(inverse);
      return { x: vector.x, y: -vector.y, z: vector.z };
    });
    const depth = points.reduce((sum, point) => sum + point.z, 0) / points.length;
    const highlighted = selected.has(side.id);
    const { fill, opacity } = faceStyle(highlighted, facing);
    return {
      id: `face-${side.id}`,
      fill,
      highlighted,
      facing,
      opacity,
      points,
      depth,
    };
  });
  projected.sort((a, b) => a.depth - b.depth);

  const all = projected.flatMap((item) => item.points);
  const xs = all.map((point) => point.x);
  const ys = all.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const width = Math.max(maxX - minX, 1e-6);
  const height = Math.max(maxY - minY, 1e-6);
  const scale = (size - pad * 2) / Math.max(width, height);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  return projected.map(({ id, fill, highlighted, facing, opacity, points }) => ({
    id,
    fill,
    highlighted,
    facing,
    opacity,
    points: points
      .map((point) => {
        const x = size / 2 + (point.x - centerX) * scale;
        const y = size / 2 + (point.y - centerY) * scale;
        return `${x.toFixed(2)},${y.toFixed(2)}`;
      })
      .join(" "),
  }));
}

export function viewIdForAxis(
  axis: "x" | "y" | "z",
  cameraDirection: THREE.Vector3,
): ViewId {
  const { positive, negative } = AXIS_VIEWS[axis];
  const positiveDir = new THREE.Vector3(
    axis === "x" ? 1 : 0,
    axis === "y" ? 1 : 0,
    axis === "z" ? 1 : 0,
  );
  if (cameraDirection.clone().normalize().dot(positiveDir) > 0.92) {
    return negative;
  }
  return positive;
}
