import { describe, expect, it } from "vitest";
import { createEmptyDocument } from "@gridfinity-studio/document";
import {
  GEOMETRY_EXPORT_FORMATS,
  documentLibraryProject,
  isGeometryExportFormat,
  titledDocument,
} from "./documentWorkspace";

describe("document workspace helpers", () => {
  it("stamps the saved title onto the document metadata", () => {
    const doc = createEmptyDocument({ title: "Bin" });
    const titled = titledDocument(doc, "Drawer bin");
    expect(titled.meta.title).toBe("Drawer bin");
    expect(titled.features).toBe(doc.features);
    expect(Date.parse(titled.meta.updatedAt)).not.toBeNaN();
  });

  it("builds a geometry library project around the titled document", () => {
    const doc = createEmptyDocument({ title: "Bin" });
    const project = documentLibraryProject({
      id: "proj-1",
      title: "Drawer bin",
      product: "box",
      document: doc,
    });
    expect(project).toMatchObject({
      id: "proj-1",
      product: "box",
      title: "Drawer bin",
      librarySchemaVersion: 2,
    });
    expect(project.document?.meta.title).toBe("Drawer bin");
    expect(project.editor).toBeUndefined();
  });

  it("keeps baseplate editor state on the saved project", () => {
    const doc = createEmptyDocument({ title: "Baseplate" });
    const editor = {
      customGridSize: true,
      sizeByDrawer: true,
      drawerFitMode: "exact" as const,
      drawerWidth: 200,
      drawerDepth: 150,
      widthSpacers: true,
      depthSpacers: false,
      widthBias: 0.25,
      depthBias: 0.5,
    };
    const project = documentLibraryProject({
      id: "plate-1",
      title: "Drawer plate",
      product: "baseplate",
      document: doc,
      editor,
    });
    expect(project.editor).toEqual(editor);
  });

  it("keeps geometry export formats and rejects PNG", () => {
    expect(GEOMETRY_EXPORT_FORMATS).toEqual([
      "stl",
      "step",
      "bambu-3mf",
      "prusa-3mf",
      "solidcraft",
    ]);
    expect(isGeometryExportFormat("step")).toBe(true);
    expect(isGeometryExportFormat("png")).toBe(false);
  });
});
