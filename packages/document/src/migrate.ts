import { DOCUMENT_SCHEMA_VERSION } from "./types.js";
import type { StudioDocument } from "./types.js";
import { createEmptyDocument } from "./create.js";

export type Migration = {
  from: number;
  to: number;
  migrate: (doc: Record<string, unknown>) => Record<string, unknown>;
};

/** Ordered migrators. Add one entry per schema bump. */
export const migrations: Migration[] = [
  {
    from: 1,
    to: 2,
    migrate: (doc) => {
      const features = Array.isArray(doc.features) ? doc.features : [];
      return {
        ...doc,
        features: features.map((raw) => {
          if (typeof raw !== "object" || raw === null) {
            return raw;
          }
          const feature = raw as Record<string, unknown>;
          if (feature.kind !== "binShell") {
            return feature;
          }
          const { stackingLip: _legacy, ...rest } = feature;
          void _legacy;
          // Prior builds stored stackingLip but never generated a lip.
          return { ...rest, lipDesign: "none" };
        }),
      };
    },
  },
  {
    from: 2,
    to: 3,
    migrate: (doc) => {
      const features = Array.isArray(doc.features) ? doc.features : [];
      return {
        ...doc,
        features: features.map((raw) => {
          if (typeof raw !== "object" || raw === null) {
            return raw;
          }
          const feature = raw as Record<string, unknown>;
          if (feature.kind !== "binShell") {
            return feature;
          }
          return {
            ...feature,
            splitToBuildPlate:
              typeof feature.splitToBuildPlate === "boolean"
                ? feature.splitToBuildPlate
                : false,
            buildPlateWidthMm:
              typeof feature.buildPlateWidthMm === "number"
                ? feature.buildPlateWidthMm
                : 250,
            buildPlateDepthMm:
              typeof feature.buildPlateDepthMm === "number"
                ? feature.buildPlateDepthMm
                : 250,
          };
        }),
      };
    },
  },
  {
    from: 3,
    to: 4,
    migrate: (doc) => {
      const features = Array.isArray(doc.features) ? doc.features : [];
      return {
        ...doc,
        features: features.map((raw) => {
          if (typeof raw !== "object" || raw === null) {
            return raw;
          }
          const feature = raw as Record<string, unknown>;
          if (feature.kind !== "binShell") {
            return feature;
          }
          return {
            ...feature,
            screws:
              typeof feature.screws === "boolean" ? feature.screws : false,
            labelSlot:
              typeof feature.labelSlot === "boolean"
                ? feature.labelSlot
                : false,
            frontSide:
              feature.frontSide === "north" ||
              feature.frontSide === "south" ||
              feature.frontSide === "east" ||
              feature.frontSide === "west"
                ? feature.frontSide
                : "south",
          };
        }),
      };
    },
  },
  {
    from: 4,
    to: 5,
    migrate: (doc) => {
      const features = Array.isArray(doc.features) ? doc.features : [];
      return {
        ...doc,
        features: features.map((raw) => {
          if (typeof raw !== "object" || raw === null) {
            return raw;
          }
          const feature = raw as Record<string, unknown>;
          if (feature.kind !== "binShell") {
            return feature;
          }
          return {
            ...feature,
            binStyle:
              feature.binStyle === "lightweight" ? "lightweight" : "normal",
            interiorWallThicknessMm:
              typeof feature.interiorWallThicknessMm === "number"
                ? feature.interiorWallThicknessMm
                : 0.8,
            compartmentsX:
              typeof feature.compartmentsX === "number"
                ? feature.compartmentsX
                : 1,
            compartmentsY:
              typeof feature.compartmentsY === "number"
                ? feature.compartmentsY
                : 1,
          };
        }),
      };
    },
  },
  {
    from: 5,
    to: 6,
    migrate: (doc) => {
      // Top-text tools are optional; absent fields stay absent.
      return { ...doc };
    },
  },
  {
    from: 6,
    to: 7,
    migrate: (doc) => {
      const features = Array.isArray(doc.features) ? doc.features : [];
      return {
        ...doc,
        features: features.map((raw) => {
          if (typeof raw !== "object" || raw === null) {
            return raw;
          }
          const feature = raw as Record<string, unknown>;
          if (feature.kind !== "binShell") {
            return feature;
          }
          return {
            ...feature,
            labelStyle:
              feature.labelStyle === "printed" ? "printed" : "tape12",
          };
        }),
      };
    },
  },
  {
    from: 7,
    to: 8,
    migrate: (doc) => {
      const features = Array.isArray(doc.features) ? doc.features : [];
      return {
        ...doc,
        features: features.map((raw) => {
          if (typeof raw !== "object" || raw === null) {
            return raw;
          }
          const feature = raw as Record<string, unknown>;
          if (feature.kind !== "binShell") {
            return feature;
          }
          return {
            ...feature,
            // 0 = full side (default). Preserve a positive custom length if set.
            labelLengthMm:
              typeof feature.labelLengthMm === "number" &&
              feature.labelLengthMm > 0
                ? feature.labelLengthMm
                : 0,
          };
        }),
      };
    },
  },
  {
    from: 8,
    to: 9,
    migrate: (doc) => {
      const features = Array.isArray(doc.features) ? doc.features : [];
      return {
        ...doc,
        features: features.map((raw) => {
          if (typeof raw !== "object" || raw === null) {
            return raw;
          }
          const feature = raw as Record<string, unknown>;
          if (feature.kind !== "binShell") {
            return feature;
          }
          const front =
            feature.frontSide === "north" ||
            feature.frontSide === "east" ||
            feature.frontSide === "west" ||
            feature.frontSide === "south"
              ? feature.frontSide
              : "south";
          const opposite =
            front === "south"
              ? "north"
              : front === "north"
                ? "south"
                : front === "east"
                  ? "west"
                  : "east";
          const scoopSide =
            feature.fingerScoopSide === "north" ||
            feature.fingerScoopSide === "south" ||
            feature.fingerScoopSide === "east" ||
            feature.fingerScoopSide === "west"
              ? feature.fingerScoopSide
              : opposite;
          return {
            ...feature,
            fingerScoop: feature.fingerScoop === true,
            fingerScoopSide: scoopSide,
            fingerScoopLengthMm:
              typeof feature.fingerScoopLengthMm === "number" &&
              feature.fingerScoopLengthMm > 0
                ? feature.fingerScoopLengthMm
                : 0,
            fingerScoopOffsetMm:
              typeof feature.fingerScoopOffsetMm === "number"
                ? feature.fingerScoopOffsetMm
                : 0,
            fingerScoopRadiusMm:
              typeof feature.fingerScoopRadiusMm === "number" &&
              feature.fingerScoopRadiusMm > 0
                ? feature.fingerScoopRadiusMm
                : 12,
          };
        }),
      };
    },
  },
  {
    from: 9,
    to: 10,
    migrate: (doc) => {
      // Mesh-cutout tools (`meshBoundsMm`, stl/step assets) are optional.
      return { ...doc };
    },
  },
  {
    from: 10,
    to: 11,
    migrate: (doc) => {
      const tools = Array.isArray(doc.tools) ? doc.tools : [];
      return {
        ...doc,
        tools: tools.map((raw) => {
          if (typeof raw !== "object" || raw === null) {
            return raw;
          }
          const tool = raw as Record<string, unknown>;
          if (tool.meshBoundsMm == null) {
            return tool;
          }
          return {
            ...tool,
            meshLayoutFace:
              tool.meshLayoutFace === "front" || tool.meshLayoutFace === "side"
                ? tool.meshLayoutFace
                : "top",
          };
        }),
      };
    },
  },
  {
    from: 11,
    to: 12,
    migrate: (doc) => {
      const tools = Array.isArray(doc.tools) ? doc.tools : [];
      return {
        ...doc,
        tools: tools.map((raw) => {
          if (typeof raw !== "object" || raw === null) {
            return raw;
          }
          const tool = raw as Record<string, unknown>;
          if (tool.meshBoundsMm == null) {
            return tool;
          }
          const legacy = tool.meshLayoutFace;
          let meshLayoutFace: string = "bottom";
          if (legacy === "front") {
            meshLayoutFace = "front";
          } else if (legacy === "side" || legacy === "left") {
            meshLayoutFace = "left";
          } else if (legacy === "back") {
            meshLayoutFace = "back";
          } else if (legacy === "right") {
            meshLayoutFace = "right";
          } else if (legacy === "bottom") {
            meshLayoutFace = "bottom";
          } else if (legacy === "top") {
            // Schema ≤11 "top" meant default Z-up (bottom sits down).
            meshLayoutFace = "bottom";
          }
          const mode = tool.meshCutoutMode;
          return {
            ...tool,
            meshLayoutFace,
            meshCutoutMode: mode === "2d" || mode === "3d" ? mode : "3d",
          };
        }),
      };
    },
  },
];

export function migrateDocument(input: unknown): StudioDocument {
  if (typeof input !== "object" || input === null) {
    throw new Error("Cannot migrate non-object document");
  }

  let current = { ...(input as Record<string, unknown>) };
  let version =
    typeof current.schemaVersion === "number" ? current.schemaVersion : 0;

  if (version > DOCUMENT_SCHEMA_VERSION) {
    throw new Error(
      `Document schemaVersion ${version} is newer than supported ${DOCUMENT_SCHEMA_VERSION}`,
    );
  }

  while (version < DOCUMENT_SCHEMA_VERSION) {
    const step = migrations.find((m) => m.from === version);
    if (!step) {
      throw new Error(`No migration registered from schemaVersion ${version}`);
    }
    current = step.migrate(current);
    version = step.to;
    current.schemaVersion = version;
  }

  // Ensure required collections exist for partially formed v1 docs.
  const base = createEmptyDocument({
    id: typeof current.id === "string" ? current.id : undefined,
    title:
      typeof (current.meta as { title?: string } | undefined)?.title === "string"
        ? (current.meta as { title: string }).title
        : undefined,
  });

  return {
    ...base,
    ...current,
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    meta: {
      ...base.meta,
      ...(typeof current.meta === "object" && current.meta
        ? (current.meta as StudioDocument["meta"])
        : {}),
    },
    gridfinity: {
      ...base.gridfinity,
      ...(typeof current.gridfinity === "object" && current.gridfinity
        ? (current.gridfinity as StudioDocument["gridfinity"])
        : {}),
    },
    assets: Array.isArray(current.assets)
      ? (current.assets as StudioDocument["assets"])
      : base.assets,
    calibrations: Array.isArray(current.calibrations)
      ? (current.calibrations as StudioDocument["calibrations"])
      : base.calibrations,
    measurements: Array.isArray(current.measurements)
      ? (current.measurements as StudioDocument["measurements"])
      : base.measurements,
    tools: Array.isArray(current.tools)
      ? (current.tools as StudioDocument["tools"])
      : base.tools,
    arrangements: Array.isArray(current.arrangements)
      ? (current.arrangements as StudioDocument["arrangements"])
      : base.arrangements,
    features: Array.isArray(current.features)
      ? (current.features as StudioDocument["features"])
      : base.features,
  };
}
