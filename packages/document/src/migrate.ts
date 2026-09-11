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
