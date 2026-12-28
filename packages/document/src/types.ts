/** Document schema version. Bump when making incompatible changes; add a migrator. */
export const DOCUMENT_SCHEMA_VERSION = 13 as const;

/** Which principal face of a mesh sits down into the bin cavity. */
export const MESH_LAYOUT_FACES = [
  "front",
  "back",
  "left",
  "right",
  "top",
  "bottom",
] as const;
export type MeshLayoutFace = (typeof MESH_LAYOUT_FACES)[number];

/** How a mesh tool cuts the bin: flat outline pocket vs 3D solid/mesh boolean. */
export const MESH_CUTOUT_MODES = ["2d", "3d"] as const;
export type MeshCutoutMode = (typeof MESH_CUTOUT_MODES)[number];

/** Cutout / bin rim lip styles. Default first — preferred stacking lip. */
export const LIP_DESIGNS = ["default", "none"] as const;
export type LipDesign = (typeof LIP_DESIGNS)[number];

/** Which side of a bin is treated as the front (labels / presentation). */
export const BIN_FRONT_SIDES = ["south", "north", "east", "west"] as const;
export type BinFrontSide = (typeof BIN_FRONT_SIDES)[number];

/**
 * Standalone bin base styles.
 * Lightweight scoops the cavity floor from the top.
 * Filled leaves the interior solid so the bin can be cut in another CAD tool.
 */
export const BIN_STYLES = ["normal", "lightweight", "filled"] as const;
export type BinStyle = (typeof BIN_STYLES)[number];

/** Interior label ledge styles for standalone bins. */
export const BIN_LABEL_STYLES = ["tape12", "printed"] as const;
export type BinLabelStyle = (typeof BIN_LABEL_STYLES)[number];

export type Vec2 = { x: number; y: number };

export type Transform2D = {
  translation: Vec2;
  /** Degrees, counter-clockwise. */
  rotationDeg: number;
  scale: Vec2;
  mirrored: boolean;
};

export type DepthProfile =
  | { kind: "constant"; depthMm: number }
  | {
      kind: "stepped";
      steps: Array<{ outlineIndex: number; depthMm: number }>;
    }
  | {
      kind: "variable";
      /** Depth samples along a region; kernel interprets during pocketing. */
      samples: Array<{ point: Vec2; depthMm: number }>;
    };

export type Polygon = {
  id: string;
  points: Vec2[];
  holes?: Vec2[][];
};

export type AssetRef = {
  id: string;
  kind: "photo" | "svg" | "dxf" | "stl" | "step" | "other";
  /** Relative path or blob/object URL key in local persistence. */
  uri: string;
  mimeType?: string;
  widthPx?: number;
  heightPx?: number;
};

/** Axis-aligned extents of an imported mesh tool (mm), before clearance. */
export type MeshBoundsMm = {
  sizeX: number;
  sizeY: number;
  sizeZ: number;
};

export type Calibration = {
  id: string;
  assetId: string;
  /** Known real-world length of a measured segment, millimeters. */
  referenceLengthMm: number;
  referenceSegment: { a: Vec2; b: Vec2 };
  /** Optional 3x3 row-major homography (image → world mm). */
  homography?: number[];
  /** Image-space paper corners when calibrated from a page. */
  imageCorners?: Vec2[];
  /**
   * Known real length between two image-space points. Applied as a uniform
   * world-mm scale on the paper homography (further calibration).
   */
  scaleSegment?: { a: Vec2; b: Vec2; lengthMm: number };
};

export type Measurement = {
  id: string;
  assetId: string;
  label?: string;
  a: Vec2;
  b: Vec2;
  lengthMm?: number;
};

export type Tool = {
  id: string;
  name: string;
  outlines: Polygon[];
  transform: Transform2D;
  depthProfile: DepthProfile;
  sourceAssetId?: string;
  clearanceMm?: number;
  /**
   * Where `outlines` live. Photo traces stay in image pixels until layout
   * and mesh evaluation map them through the current paper calibration.
   * Undefined is treated as `"world"` for older documents.
   */
  outlineSpace?: "image" | "world";
  /** Built-in layout primitive (not a photo trace). */
  builtinShape?: BuiltinShapeKind;
  /** Raised rim label when `builtinShape` is `"topText"`. */
  topText?: TopTextLabel;
  /**
   * When set, this tool is a 3D mesh cutout. Layout uses a footprint from
   * these bounds (or a projected silhouette); the cavity is a boolean of
   * the imported solid offset by {@link clearanceMm}.
   */
  meshBoundsMm?: MeshBoundsMm;
  /**
   * Which principal face points down into the cavity. Remaps footprint
   * axes and cutter pre-rotation. Defaults to `"bottom"`.
   */
  meshLayoutFace?: MeshLayoutFace;
  /**
   * `"2d"` — silhouette outline with a flat pocket floor (like photo cutouts).
   * `"3d"` — subtract the placed mesh/solid (default for STL).
   */
  meshCutoutMode?: MeshCutoutMode;
  /**
   * Raw projected silhouette (before clearance inflate), centered at origin
   * in layout XY. When present, layout outlines are grown from this hull.
   */
  meshSilhouetteMm?: Vec2[];
};

export type TopTextLabel = {
  content: string;
  /** Letter height in mm (not extrude height). */
  sizeMm: number;
};

export type BuiltinShapeKind =
  | "fingerNotch"
  | "circle"
  | "square"
  | "rectangle"
  | "hexagon"
  | "topText";

export type ArrangementPlacement = {
  toolId: string;
  transform: Transform2D;
};

export type Arrangement = {
  id: string;
  name: string;
  /** Target bin or baseplate feature id this layout fills. */
  targetFeatureId?: string;
  placements: ArrangementPlacement[];
  clearanceMm: number;
};

export type GridfinityProfile = {
  gridSizeMm: number;
  heightUnitMm: number;
  magnetDiameterMm: number;
  magnetDepthMm: number;
};

export type Feature =
  | {
      id: string;
      kind: "baseplate";
      unitsX: number;
      unitsY: number;
      magnets: boolean;
      /** M3 screw holes in the four corners of each grid unit. */
      screws: boolean;
      /**
       * Thin mid-span walls between cell corners (Doug Kremer / DJR-style
       * ultralight skeleton). Corner socket geometry stays full-thickness.
       */
      ultralight: boolean;
      /**
       * Peanut interconnect receptacles at edge grid intersections, plus
       * separately printed peanut keys beside the plate.
       */
      interconnects: boolean;
      /** Extra male peanut keys beyond one per receptacle. */
      peanutExtraCount: number;
      /** When true, split the grid into segments that fit the build plate. */
      splitToBuildPlate: boolean;
      /** Build volume width (mm). Used when splitToBuildPlate is true. */
      buildPlateWidthMm: number;
      /** Build volume depth (mm). Used when splitToBuildPlate is true. */
      buildPlateDepthMm: number;
      /** Extra rim west of the unit grid (mm), typically from drawer leftover. */
      spacerWestMm: number;
      spacerEastMm: number;
      spacerSouthMm: number;
      spacerNorthMm: number;
    }
  | {
      id: string;
      kind: "binShell";
      unitsX: number;
      unitsY: number;
      /**
       * Occupied grid cells inside the unitsX × unitsY bounds.
       * Missing or empty means every cell is occupied.
       */
      occupiedCells?: Array<{ col: number; row: number }>;
      heightUnits: number;
      wallThicknessMm: number;
      /** Divider wall thickness between compartments (mm). */
      interiorWallThicknessMm: number;
      /** Compartment grid along X (1 = no dividers). */
      compartmentsX: number;
      /** Compartment grid along Y (1 = no dividers). */
      compartmentsY: number;
      /** Solid vs top-scooped cavity floor for standalone bins. */
      binStyle: BinStyle;
      /** Rim lip on the cutout tray. `"none"` keeps a flat top. */
      lipDesign: LipDesign;
      magnets: boolean;
      /**
       * Legacy field retained for document compatibility. Standalone bins no
       * longer expose screw holes; prefer magnets-only bases.
       */
      screws: boolean;
      /** Interior 45° label ledge(s) on the chosen wall of each compartment. */
      labelSlot: boolean;
      /** Tape shelf vs swappable 3D-printed label plate socket. */
      labelStyle: BinLabelStyle;
      /**
       * Along-wall label length (mm). `0` (default) spans the full compartment
       * side; a positive value centers a custom-length tab.
       */
      labelLengthMm: number;
      /**
       * Which wall receives label ledges (and is treated as the front).
       * Does not change the bin's footprint or height.
       */
      frontSide: BinFrontSide;
      /** Floor-wall finger scoop for easier part removal. */
      fingerScoop: boolean;
      /** Wall that receives the scoop (defaults opposite label on the short axis). */
      fingerScoopSide: BinFrontSide;
      /**
       * Along-wall scoop length (mm). `0` spans the full compartment side;
       * a positive value is a custom length (reposition with offset).
       */
      fingerScoopLengthMm: number;
      /** Along-wall offset from the compartment center (mm). */
      fingerScoopOffsetMm: number;
      /** Scoop fillet radius at the floor–wall corner (mm). */
      fingerScoopRadiusMm: number;
      /** Solid floor between the pocket and the Gridfinity socket (mm). */
      pocketOffsetMm?: number;
      /** When true, unitsX/unitsY stay user-set instead of shrinking to tools. */
      customGrid?: boolean;
      /** When true, gridfinity.gridSizeMm is user-set instead of the 42 mm default. */
      customGridSize?: boolean;
      /** When true, split the insert into segments that fit the build plate. */
      splitToBuildPlate: boolean;
      /** Build volume width (mm). Used when splitToBuildPlate is true. */
      buildPlateWidthMm: number;
      /** Build volume depth (mm). Used when splitToBuildPlate is true. */
      buildPlateDepthMm: number;
    }
  | {
      id: string;
      kind: "magnetHoles";
      parentFeatureId: string;
      diameterMm: number;
      depthMm: number;
    }
  | {
      id: string;
      kind: "stackingLip";
      parentFeatureId: string;
    }
  | {
      id: string;
      kind: "labelPlate";
      parentFeatureId: string;
      text: string;
      heightMm: number;
    }
  | {
      id: string;
      kind: "cavitySubtract";
      parentFeatureId: string;
      toolId: string;
      placementId?: string;
    }
  | {
      id: string;
      kind: "fingerNotch";
      parentFeatureId: string;
      diameterMm: number;
      position: Vec2;
    };

export type ProjectMeta = {
  title: string;
  createdAt: string;
  updatedAt: string;
  units: "mm";
};

export type StudioDocument = {
  schemaVersion: typeof DOCUMENT_SCHEMA_VERSION;
  id: string;
  meta: ProjectMeta;
  gridfinity: GridfinityProfile;
  assets: AssetRef[];
  calibrations: Calibration[];
  measurements: Measurement[];
  tools: Tool[];
  arrangements: Arrangement[];
  features: Feature[];
};

export type DocumentDiagnostic = {
  path: string;
  message: string;
  severity: "error" | "warning";
};
