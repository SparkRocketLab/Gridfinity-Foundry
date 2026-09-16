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

  it("migrates v4 binShell features with style and divider defaults", () => {
    const doc = createEmptyDocument();
    const migrated = migrateDocument({
      ...doc,
      schemaVersion: 4,
      features: [
        {
          id: "bin-1",
          kind: "binShell",
          unitsX: 2,
          unitsY: 1,
          heightUnits: 6,
          wallThicknessMm: 1.2,
          lipDesign: "default",
          magnets: false,
          screws: false,
          labelSlot: false,
          frontSide: "south",
          pocketOffsetMm: 1,
          splitToBuildPlate: false,
          buildPlateWidthMm: 250,
          buildPlateDepthMm: 250,
        },
      ],
    });
    expect(migrated.schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);
    expect(migrated.features[0]).toMatchObject({
      binStyle: "normal",
      interiorWallThicknessMm: 0.8,
      compartmentsX: 1,
      compartmentsY: 1,
    });
  });

  it("migrates v6 binShell features with label style and length defaults", () => {
    const doc = createEmptyDocument();
    const migrated = migrateDocument({
      ...doc,
      schemaVersion: 6,
      features: [
        {
          id: "bin-1",
          kind: "binShell",
          unitsX: 2,
          unitsY: 1,
          heightUnits: 6,
          wallThicknessMm: 1.2,
          interiorWallThicknessMm: 0.8,
          compartmentsX: 1,
          compartmentsY: 1,
          binStyle: "normal",
          lipDesign: "default",
          magnets: false,
          screws: false,
          labelSlot: true,
          frontSide: "south",
          pocketOffsetMm: 1,
          splitToBuildPlate: false,
          buildPlateWidthMm: 250,
          buildPlateDepthMm: 250,
        },
      ],
    });
    expect(migrated.schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);
    expect(DOCUMENT_SCHEMA_VERSION).toBe(9);
    expect(migrated.features[0]).toMatchObject({
      labelStyle: "tape12",
      labelLengthMm: 0,
      fingerScoop: false,
      fingerScoopSide: "north",
      fingerScoopLengthMm: 0,
      fingerScoopOffsetMm: 0,
      fingerScoopRadiusMm: 12,
    });
  });
});
