import type { EvaluationResult } from "@gridfinity-studio/geometry";

export type ExportFormat = "stl" | "3mf" | "step" | "dxf" | "svg" | "pdf";

export type ExportResult = {
  format: ExportFormat;
  mimeType: string;
  filename: string;
  bytes: Uint8Array;
};

/**
 * Exporters consume evaluated B-rep / curves from the geometry kernel —
 * never display meshes alone (except triangulated STL/3MF from B-rep).
 */
export async function exportModel(
  _evaluation: EvaluationResult,
  format: ExportFormat,
): Promise<ExportResult> {
  throw new Error(`Exporter for "${format}" is not implemented yet`);
}

export const SUPPORTED_EXPORT_FORMATS: ExportFormat[] = [
  "stl",
  "3mf",
  "step",
  "dxf",
  "svg",
  "pdf",
];
