import type { StudioDocument } from "@gridfinity-studio/document";
import {
  LIBRARY_SCHEMA_VERSION,
  type BaseplateEditorState,
  type LibraryProduct,
  type StoredProject,
} from "../persist/projectStore";
import type { GeometryExportFormat } from "./ExportDialog";
import type { StudioExportFormat } from "./types";

export const GEOMETRY_EXPORT_FORMATS: GeometryExportFormat[] = [
  "stl",
  "step",
  "bambu-3mf",
  "prusa-3mf",
  "solidcraft",
];

export function isGeometryExportFormat(
  format: StudioExportFormat,
): format is GeometryExportFormat {
  return format !== "png";
}

export function titledDocument(
  document: StudioDocument,
  title: string,
): StudioDocument {
  return {
    ...document,
    meta: { ...document.meta, title, updatedAt: new Date().toISOString() },
  };
}

export function documentLibraryProject({
  id,
  title,
  product,
  document,
  editor,
}: {
  id: string;
  title: string;
  product: Exclude<LibraryProduct, "labels">;
  document: StudioDocument;
  editor?: BaseplateEditorState;
}): StoredProject {
  return {
    id,
    librarySchemaVersion: LIBRARY_SCHEMA_VERSION,
    product,
    title,
    updatedAt: new Date().toISOString(),
    document: titledDocument(document, title),
    ...(editor ? { editor } : {}),
  };
}
