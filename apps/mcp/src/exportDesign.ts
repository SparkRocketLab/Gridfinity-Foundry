import { mkdir, readFile, writeFile } from "node:fs/promises";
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
  applyExportGeometry,
  documentHasStlMeshTools,
  evaluateDocument,
  exportDocumentSolids,
  type CadAssetBytes,
  type EvaluationResult,
} from "@gridfinity-studio/geometry";
import { ToolFailure } from "./errors.js";
import { readDocumentFile, resolveDocumentPath } from "./files.js";
import { ensureManifold } from "./manifold.js";
import { ensureOpenCascade } from "./opencascade.js";
import type { DesignDiagnostic } from "./summary.js";

export type ExportModelFormat =
  | "stl"
  | "step"
  | "bambu-3mf"
  | "prusa-3mf"
  | "solidcraft";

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

function asCadAssetBytes(
  assetBytes: Record<string, Uint8Array>,
): CadAssetBytes {
  const converted: CadAssetBytes = {};
  for (const [key, bytes] of Object.entries(assetBytes)) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    converted[key] = copy.buffer;
  }
  return converted;
}

async function evaluateForExport(
  document: StudioDocument,
  assetBytes: Record<string, Uint8Array>,
): Promise<EvaluationResult> {
  const cadBytes = asCadAssetBytes(assetBytes);
  const hasBaseplate = document.features.some(
    (feature) => feature.kind === "baseplate",
  );
  const hasBin = document.features.some((feature) => feature.kind === "binShell");
  if (hasBaseplate || hasBin) {
    await ensureOpenCascade();
  }
  if (documentHasStlMeshTools(document)) {
    await ensureManifold();
  }
  let evaluation = await evaluateDocument(document, { assetBytes: cadBytes });
  if (hasBaseplate) {
    const built = await exportDocumentSolids(document, {
      mesh: true,
      step: true,
      assetBytes: cadBytes,
    });
    evaluation = applyExportGeometry(evaluation, built);
  }
  if (evaluation.peanutKeyPlan && evaluation.peanutKeyPlan.count > 0) {
    const kernel = new BaseplateMeshKernel();
    evaluation = await kernel.withExportParts(evaluation);
  }
  return evaluation;
}

function exportDestination(
  documentPath: string,
  outputPath: string | undefined,
  filename: string,
): string {
  if (!outputPath) {
    return path.join(path.dirname(documentPath), filename);
  }
  const requested = resolveDocumentPath(outputPath);
  const actualExt = path.extname(filename);
  const requestedExt = path.extname(requested);
  if (requestedExt.toLowerCase() === actualExt.toLowerCase()) {
    return requested;
  }
  if (!requestedExt) {
    return `${requested}${actualExt}`;
  }
  return `${requested.slice(0, requested.length - requestedExt.length)}${actualExt}`;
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
  if (format === "solidcraft") {
    return `${slug}.sc`;
  }
  return `${slug}.stl`;
}

async function loadAssetBytes(
  document: StudioDocument,
  documentPath: string,
): Promise<Record<string, Uint8Array>> {
  const directory = path.dirname(documentPath);
  const bytes: Record<string, Uint8Array> = {};
  for (const asset of document.assets) {
    if (asset.kind !== "stl" && asset.kind !== "step") {
      continue;
    }
    const candidate = path.isAbsolute(asset.uri)
      ? asset.uri
      : path.join(directory, asset.uri);
    try {
      const file = await readFile(candidate);
      bytes[asset.uri] = file;
      bytes[asset.id] = file;
    } catch {
      // Missing bytes are reported by the SolidCraft writer for 3D cavities.
    }
  }
  return bytes;
}

export async function exportDesign(
  input: ExportModelInput,
): Promise<ExportModelResult> {
  const loaded = await readDocumentFile(input.path);
  const documentPath = resolveDocumentPath(input.path);
  const assetBytes = await loadAssetBytes(loaded.document, documentPath);
  const evaluation = await evaluateForExport(loaded.document, assetBytes);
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
    assetBytes,
  });
  const destination = exportDestination(
    documentPath,
    input.outputPath,
    file.filename,
  );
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
