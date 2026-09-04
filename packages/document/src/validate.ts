import { DOCUMENT_SCHEMA_VERSION } from "./types.js";
import type { DocumentDiagnostic, StudioDocument } from "./types.js";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const requireArray = (
  doc: Record<string, unknown>,
  key: string,
  diagnostics: DocumentDiagnostic[],
): void => {
  if (!Array.isArray(doc[key])) {
    diagnostics.push({
      path: key,
      message: `Expected array at "${key}"`,
      severity: "error",
    });
  }
};

/** Structural validation. Does not guarantee geometric validity. */
export function validateDocument(input: unknown): DocumentDiagnostic[] {
  const diagnostics: DocumentDiagnostic[] = [];

  if (!isObject(input)) {
    return [
      {
        path: "",
        message: "Document must be an object",
        severity: "error",
      },
    ];
  }

  if (input.schemaVersion !== DOCUMENT_SCHEMA_VERSION) {
    diagnostics.push({
      path: "schemaVersion",
      message: `Unsupported schemaVersion ${String(input.schemaVersion)}; expected ${DOCUMENT_SCHEMA_VERSION}`,
      severity: "error",
    });
  }

  if (typeof input.id !== "string" || input.id.length === 0) {
    diagnostics.push({
      path: "id",
      message: "Document id is required",
      severity: "error",
    });
  }

  if (!isObject(input.meta)) {
    diagnostics.push({
      path: "meta",
      message: "meta is required",
      severity: "error",
    });
  } else {
    if (typeof input.meta.title !== "string") {
      diagnostics.push({
        path: "meta.title",
        message: "meta.title must be a string",
        severity: "error",
      });
    }
    if (input.meta.units !== "mm") {
      diagnostics.push({
        path: "meta.units",
        message: 'meta.units must be "mm"',
        severity: "error",
      });
    }
  }

  if (!isObject(input.gridfinity)) {
    diagnostics.push({
      path: "gridfinity",
      message: "gridfinity profile is required",
      severity: "error",
    });
  } else {
    for (const key of [
      "gridSizeMm",
      "heightUnitMm",
      "magnetDiameterMm",
      "magnetDepthMm",
    ] as const) {
      const value = input.gridfinity[key];
      if (typeof value !== "number" || !(value > 0)) {
        diagnostics.push({
          path: `gridfinity.${key}`,
          message: `${key} must be a positive number`,
          severity: "error",
        });
      }
    }
  }

  for (const key of [
    "assets",
    "calibrations",
    "measurements",
    "tools",
    "arrangements",
    "features",
  ] as const) {
    requireArray(input, key, diagnostics);
  }

  if (Array.isArray(input.tools)) {
    for (const [index, tool] of input.tools.entries()) {
      if (!isObject(tool)) {
        diagnostics.push({
          path: `tools[${index}]`,
          message: "Tool must be an object",
          severity: "error",
        });
        continue;
      }
      if (!isObject(tool.depthProfile)) {
        diagnostics.push({
          path: `tools[${index}].depthProfile`,
          message: "Each tool requires a depthProfile (constant, stepped, or variable)",
          severity: "error",
        });
      }
    }
  }

  return diagnostics;
}

export function isValidDocument(input: unknown): input is StudioDocument {
  return validateDocument(input).every((d) => d.severity !== "error");
}
