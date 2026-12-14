import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  migrateDocument,
  validateDocument,
  type StudioDocument,
} from "@gridfinity-studio/document";
import { ToolFailure } from "./errors.js";

export function resolveDocumentPath(filePath: string): string {
  return path.resolve(filePath);
}

export async function readDocumentFile(
  filePath: string,
): Promise<{ document: StudioDocument; migrated: boolean }> {
  const absolute = resolveDocumentPath(filePath);
  let text: string;
  try {
    text = await readFile(absolute, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      throw new ToolFailure(`No document at ${absolute}.`);
    }
    throw new ToolFailure(
      error instanceof Error ? error.message : `Could not read ${absolute}.`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ToolFailure(`${absolute} is not JSON.`);
  }

  const beforeVersion =
    typeof parsed === "object" &&
    parsed !== null &&
    "schemaVersion" in parsed &&
    typeof parsed.schemaVersion === "number"
      ? parsed.schemaVersion
      : undefined;

  let document: StudioDocument;
  try {
    document = migrateDocument(parsed);
  } catch (error) {
    throw new ToolFailure(
      error instanceof Error ? error.message : "Could not upgrade the document.",
    );
  }

  const errors = validateDocument(document).filter(
    (item) => item.severity === "error",
  );
  if (errors.length > 0) {
    throw new ToolFailure(errors.map((item) => item.message).join(" "));
  }

  return {
    document,
    migrated: beforeVersion !== document.schemaVersion,
  };
}

export async function writeDocumentFile(
  filePath: string,
  document: StudioDocument,
): Promise<string> {
  const absolute = resolveDocumentPath(filePath);
  const errors = validateDocument(document).filter(
    (item) => item.severity === "error",
  );
  if (errors.length > 0) {
    throw new ToolFailure(errors.map((item) => item.message).join(" "));
  }
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, `${JSON.stringify(document, null, 2)}\n`, "utf8");
  return absolute;
}
