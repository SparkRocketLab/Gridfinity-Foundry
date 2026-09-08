import {
  DOCUMENT_SCHEMA_VERSION,
  type GridfinityProfile,
  type StudioDocument,
  type Transform2D,
} from "./types.js";

export const DEFAULT_GRIDFINITY_PROFILE: GridfinityProfile = {
  gridSizeMm: 42,
  heightUnitMm: 7,
  magnetDiameterMm: 6.5,
  magnetDepthMm: 2.4,
};

export const identityTransform2D = (): Transform2D => ({
  translation: { x: 0, y: 0 },
  rotationDeg: 0,
  scale: { x: 1, y: 1 },
  mirrored: false,
});

export function createEntityId(prefix = "id"): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export type CreateDocumentOptions = {
  title?: string;
  gridfinity?: Partial<GridfinityProfile>;
  id?: string;
};

export function createEmptyDocument(
  options: CreateDocumentOptions = {},
): StudioDocument {
  const now = new Date().toISOString();
  return {
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    id: options.id ?? createEntityId("doc"),
    meta: {
      title: options.title ?? "Untitled",
      createdAt: now,
      updatedAt: now,
      units: "mm",
    },
    gridfinity: {
      ...DEFAULT_GRIDFINITY_PROFILE,
      ...options.gridfinity,
    },
    assets: [],
    calibrations: [],
    measurements: [],
    tools: [],
    arrangements: [],
    features: [],
  };
}
