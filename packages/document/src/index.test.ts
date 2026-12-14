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
    expect(DOCUMENT_SCHEMA_VERSION).toBe(12);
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

  it("migrates v9 documents to current schema", () => {
    const doc = createEmptyDocument();
    const migrated = migrateDocument({
      ...doc,
      schemaVersion: 9,
    });
    expect(migrated.schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);
    expect(migrated.tools).toEqual([]);
  });

  it("migrates v10 mesh tools through to six-face + cutout mode", () => {
    const doc = createEmptyDocument();
    const migrated = migrateDocument({
      ...doc,
      schemaVersion: 10,
      tools: [
        {
          id: "m1",
          name: "Ghost",
          outlines: [],
          transform: {
            translation: { x: 0, y: 0 },
            rotationDeg: 0,
            scale: { x: 1, y: 1 },
            mirrored: false,
          },
          depthProfile: { kind: "constant", depthMm: 10 },
          meshBoundsMm: { sizeX: 20, sizeY: 10, sizeZ: 8 },
        },
      ],
    });
    expect(migrated.schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);
    expect(migrated.tools[0]).toMatchObject({
      meshLayoutFace: "bottom",
      meshCutoutMode: "3d",
    });
  });

  it("maps legacy top/side faces to bottom/left", () => {
    const doc = createEmptyDocument();
    const migrated = migrateDocument({
      ...doc,
      schemaVersion: 11,
      tools: [
        {
          id: "m1",
          name: "A",
          outlines: [],
          transform: {
            translation: { x: 0, y: 0 },
            rotationDeg: 0,
            scale: { x: 1, y: 1 },
            mirrored: false,
          },
          depthProfile: { kind: "constant", depthMm: 10 },
          meshBoundsMm: { sizeX: 20, sizeY: 10, sizeZ: 8 },
          meshLayoutFace: "top",
        },
        {
          id: "m2",
          name: "B",
          outlines: [],
          transform: {
            translation: { x: 0, y: 0 },
            rotationDeg: 0,
            scale: { x: 1, y: 1 },
            mirrored: false,
          },
          depthProfile: { kind: "constant", depthMm: 10 },
          meshBoundsMm: { sizeX: 20, sizeY: 10, sizeZ: 8 },
          meshLayoutFace: "side",
        },
      ],
    });
    expect(migrated.tools[0]).toMatchObject({
      meshLayoutFace: "bottom",
      meshCutoutMode: "3d",
    });
    expect(migrated.tools[1]).toMatchObject({
      meshLayoutFace: "left",
      meshCutoutMode: "3d",
    });
  });

  it("keeps non-bin features and non-object entries while filling bin defaults", () => {
    const doc = createEmptyDocument();
    const migrated = migrateDocument({
      ...doc,
      schemaVersion: 8,
      features: [
        null,
        {
          id: "plate",
          kind: "baseplate",
          unitsX: 2,
          unitsY: 1,
          magnets: true,
        },
        {
          id: "bin-1",
          kind: "binShell",
          unitsX: 1,
          unitsY: 1,
          heightUnits: 3,
          wallThicknessMm: 1.2,
          lipDesign: "default",
          magnets: true,
          screws: false,
          labelSlot: false,
          labelStyle: "tape12",
          labelLengthMm: 0,
          frontSide: "east",
          pocketOffsetMm: 1,
        },
      ],
    });
    expect(migrated.features[0]).toBeNull();
    expect(migrated.features[1]).toMatchObject({
      kind: "baseplate",
      unitsX: 2,
      magnets: true,
    });
    expect(migrated.features[2]).toMatchObject({
      kind: "binShell",
      frontSide: "east",
      magnets: true,
      fingerScoop: false,
      fingerScoopSide: "west",
    });
  });
});
