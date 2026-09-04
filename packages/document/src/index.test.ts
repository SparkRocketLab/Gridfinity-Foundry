import { describe, expect, it } from "vitest";
import {
  createEmptyDocument,
  DOCUMENT_SCHEMA_VERSION,
  isValidDocument,
  migrateDocument,
  validateDocument,
} from "./index.js";

describe("createEmptyDocument", () => {
  it("creates a v1 document with depth-ready collections", () => {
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
});
