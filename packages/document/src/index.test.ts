import { describe, expect, it } from "vitest";
import {
  createEmptyDocument,
  DOCUMENT_SCHEMA_VERSION,
  isValidDocument,
  migrateDocument,
  validateDocument,
} from "./index.js";

describe("createEmptyDocument", () => {
  it("creates a document with depth-ready collections", () => {
    const doc = createEmptyDocument({ title: "Demo" });
    expect(doc.schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);
    expect(doc.meta.title).toBe("Demo");
    expect(doc.gridfinity.gridSizeMm).toBe(42);
    expect(doc.tools).toEqual([]);
    expect(doc.features).toEqual([]);
    expect(isValidDocument(doc)).toBe(true);
  });
});

describe("validateDocument", () => {
  it("rejects missing depthProfile on tools", () => {
    const doc = createEmptyDocument();
    const invalid = {
      ...doc,
      tools: [
        {
          id: "t1",
          name: "Wrench",
          outlines: [],
          transform: {
            translation: { x: 0, y: 0 },
            rotationDeg: 0,
            scale: { x: 1, y: 1 },
            mirrored: false,
          },
        },
      ],
    };
    const diagnostics = validateDocument(invalid);
    expect(diagnostics.some((d) => d.path.includes("depthProfile"))).toBe(
      true,
    );
  });
});

describe("migrateDocument", () => {
  it("accepts current schema documents", () => {
    const doc = createEmptyDocument();
    expect(migrateDocument(doc).id).toBe(doc.id);
  });

  it("migrates v1 binShell stackingLip to lipDesign none", () => {
    const doc = createEmptyDocument();
    const migrated = migrateDocument({
      ...doc,
      schemaVersion: 1,
      features: [
        {
          id: "insert-bin",
          kind: "binShell",
          unitsX: 2,
          unitsY: 2,
          heightUnits: 4,
          wallThicknessMm: 1,
          stackingLip: true,
          magnets: false,
          pocketOffsetMm: 0,
        },
      ],
    });
    expect(migrated.schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);
    expect(migrated.features[0]).toMatchObject({
      kind: "binShell",
      lipDesign: "none",
      splitToBuildPlate: false,
      buildPlateWidthMm: 250,
      buildPlateDepthMm: 250,
      screws: false,
      labelSlot: false,
      frontSide: "south",
    });
    expect(migrated.features[0]).not.toHaveProperty("stackingLip");
  });

  it("migrates v3 binShell features with screws and label defaults", () => {
    const doc = createEmptyDocument();
    const migrated = migrateDocument({
      ...doc,
      schemaVersion: 3,
      features: [
        {
          id: "insert-bin",
          kind: "binShell",
          unitsX: 2,
          unitsY: 2,
          heightUnits: 4,
          wallThicknessMm: 1,
          lipDesign: "default",
          magnets: false,
          pocketOffsetMm: 0,
          splitToBuildPlate: false,
          buildPlateWidthMm: 250,
          buildPlateDepthMm: 250,
        },
      ],
    });
    expect(migrated.schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);
    expect(migrated.features[0]).toMatchObject({
      screws: false,
      labelSlot: false,
      frontSide: "south",
    });
  });
});
