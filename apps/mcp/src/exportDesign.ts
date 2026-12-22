import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { binShellFeature } from "@gridfinity-studio/app-core";
import type { StudioDocument } from "@gridfinity-studio/document";
import {
  baseplateExportFilename,
  binExportFilename,
  exportModel,
  insertExportFilename,
  type ExportFormat,
  type FilamentType,
} from "@gridfinity-studio/exporters";
import {
  BaseplateMeshKernel,
  evaluateDocument,
  exportDocumentSolids,
  type EvaluationResult,
} from "@gridfinity-studio/geometry";
import { ToolFailure } from "./errors.js";
import { readDocumentFile, resolveDocumentPath } from "./files.js";
import { ensureOpenCascade } from "./opencascade.js";
import type { DesignDiagnostic } from "./summary.js";

export type ExportModelFormat = "stl" | "step" | "bambu-3mf" | "prusa-3mf";

export type ExportModelInput = {
  path: string;
  format: ExportModelFormat;
  outputPath?: string;
  filament?: FilamentType;
};

export type ExportModelResult = {
  path: string;
  documentPath: string;
  format: ExportModelFormat;
  filename: string;
  bytes: number;
  zipped: boolean;
  diagnostics: DesignDiagnostic[];
};

function mergeBaseplateSolids(
  evaluation: EvaluationResult,
  built: EvaluationResult,
): EvaluationResult {
  const byId = new Map(
    built.meshPreview
      .filter((mesh) => mesh.role === "baseplate-segment" && mesh.id)
      .map((mesh) => [mesh.id, mesh] as const),
  );
  const meshPreview =
    byId.size === 0
      ? evaluation.meshPreview
      : evaluation.meshPreview.map((mesh) => {
          if (mesh.role !== "baseplate-segment" || !mesh.id) {
            return mesh;
          }
          const replacement = byId.get(mesh.id);
          if (!replacement) {
            return mesh;
          }
          return {
            ...replacement,
            grid: replacement.grid ?? mesh.grid,
          };
        });
  return {
    ...evaluation,
    meshPreview,
    solids: [...evaluation.solids, ...built.solids],
    diagnostics: [...evaluation.diagnostics, ...built.diagnostics],
  };
}

async function evaluateForExport(
  document: StudioDocument,
): Promise<EvaluationResult> {
  const hasBaseplate = document.features.some(
    (feature) => feature.kind === "baseplate",
  );
  const hasBin = document.features.some((feature) => feature.kind === "binShell");
  if (hasBaseplate || hasBin) {
    await ensureOpenCascade();
  }
  let evaluation = await evaluateDocument(document);
  if (hasBaseplate) {
    const built = await exportDocumentSolids(document, {
      mesh: true,
      step: true,
    });
    evaluation = mergeBaseplateSolids(evaluation, built);
  }
  if (evaluation.peanutKeyPlan && evaluation.peanutKeyPlan.count > 0) {
    const kernel = new BaseplateMeshKernel();
    evaluation = await kernel.withExportParts(evaluation);
  }
  return evaluation;
}

function exportFilename(
  document: StudioDocument,
  format: ExportFormat,
): string {
  const bin = binShellFeature(document);
  const plate = document.features.find((feature) => feature.kind === "baseplate");
  if (bin && !plate) {
    if (document.tools.length > 0) {
      return insertExportFilename(
        bin.unitsX,
        bin.unitsY,
        bin.heightUnits,
        format,
      );
    }
    return binExportFilename(bin.unitsX, bin.unitsY, bin.heightUnits, format);
  }
  if (plate && plate.kind === "baseplate" && !bin) {
    return baseplateExportFilename(
      plate.unitsX,
      plate.unitsY,
      document.gridfinity.gridSizeMm,
      false,
      format,
    );
  }
  const slug =
    document.meta.title
      .replace(/[^\w.-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "model";
  if (format === "step") {
    return `${slug}.step`;
  }
  if (format === "bambu-3mf") {
    return `${slug}-bambu.3mf`;
  }
  if (format === "prusa-3mf") {
    return `${slug}-prusa.3mf`;
  }
  return `${slug}.stl`;
}

export async function exportDesign(
  input: ExportModelInput,
): Promise<ExportModelResult> {
  const loaded = await readDocumentFile(input.path);
  const documentPath = resolveDocumentPath(input.path);
  const evaluation = await evaluateForExport(loaded.document);
  const exportErrors = evaluation.diagnostics.filter(
    (item) => item.severity === "error",
  );
  if (exportErrors.length > 0 || evaluation.meshPreview.length === 0) {
    const detail = evaluation.diagnostics.map((item) => item.message).join(" ");
    throw new ToolFailure(detail || "No mesh available to export.");
  }
  const file = await exportModel(evaluation, input.format, {
    filename: exportFilename(loaded.document, input.format),
    gridSizeMm: loaded.document.gridfinity.gridSizeMm,
    document: loaded.document,
    filament: input.filament,
  });
  const destination = input.outputPath
    ? resolveDocumentPath(input.outputPath)
    : path.join(path.dirname(documentPath), file.filename);
  if (destination === documentPath) {
    throw new ToolFailure(
      "The export path has to be a different file from the document JSON.",
    );
  }
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, file.bytes);
  return {
    path: destination,
    documentPath,
    format: input.format,
    filename: file.filename,
    bytes: file.bytes.byteLength,
    zipped: file.mimeType === "application/zip",
    diagnostics: evaluation.diagnostics,
  };
}
