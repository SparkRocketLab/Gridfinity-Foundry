import { strToU8, zipSync } from "fflate";
import type { StudioDocument } from "@gridfinity-studio/document";
import binTemplate from "./templates/bin.json";
import baseplateTemplate from "./templates/baseplate.json";

type SolidCraftParam = {
  name: string;
  expr: string;
  unit: string;
  model: boolean;
};

type SolidCraftFeature = {
  name?: string;
  suppressed?: boolean;
};

type SolidCraftDocument = {
  format: string;
  name: string;
  units: string;
  params: SolidCraftParam[];
  features: SolidCraftFeature[];
};

function cloneTemplate(template: SolidCraftDocument): SolidCraftDocument {
  return JSON.parse(JSON.stringify(template)) as SolidCraftDocument;
}

function lengthExpr(mm: number): string {
  const rounded = Number(mm.toFixed(4));
  return `${Object.is(rounded, -0) ? "0" : String(rounded)} mm`;
}

function countExpr(value: number): string {
  return String(value);
}

function setParam(doc: SolidCraftDocument, name: string, expr: string): void {
  const param = doc.params.find((item) => item.name === name);
  if (!param) {
    throw new Error(`SolidCraft template is missing parameter ${name}`);
  }
  param.expr = expr;
}

function setSuppressed(
  doc: SolidCraftDocument,
  name: string,
  suppressed: boolean,
): void {
  const feature = doc.features.find((item) => item.name === name);
  if (!feature) {
    throw new Error(`SolidCraft template is missing feature ${name}`);
  }
  feature.suppressed = suppressed;
}

function packDesign(doc: SolidCraftDocument): Uint8Array {
  return zipSync({
    "container.json": strToU8(
      `${JSON.stringify({ format: "solidcraft-container/1" })}\n`,
    ),
    "document.json": strToU8(`${JSON.stringify(doc)}\n`),
  });
}

function writeBin(document: StudioDocument): Uint8Array {
  const feature = document.features.find((item) => item.kind === "binShell");
  if (!feature || feature.kind !== "binShell") {
    throw new Error("No bin available to export");
  }
  const doc = cloneTemplate(binTemplate as SolidCraftDocument);
  doc.name = document.meta.title || "Bin";
  setParam(doc, "Grid", lengthExpr(document.gridfinity.gridSizeMm));
  setParam(doc, "UnitsX", countExpr(feature.unitsX));
  setParam(doc, "UnitsY", countExpr(feature.unitsY));
  setParam(doc, "HeightUnits", countExpr(feature.heightUnits));
  setParam(doc, "Wall", lengthExpr(feature.wallThicknessMm));
  setParam(doc, "Floor", lengthExpr(feature.pocketOffsetMm ?? 1.2));
  setParam(doc, "Lip", feature.lipDesign === "none" ? "0" : "1");
  setParam(doc, "MagnetD", lengthExpr(document.gridfinity.magnetDiameterMm));
  setParam(doc, "MagnetDepth", lengthExpr(document.gridfinity.magnetDepthMm));
  const filled = feature.binStyle === "filled";
  setSuppressed(doc, "Cavity", filled);
  setSuppressed(doc, "MagnetHole", !feature.magnets);
  setSuppressed(doc, "MagnetHoles", !feature.magnets);
  setSuppressed(doc, "StackingLip", feature.lipDesign === "none");
  return packDesign(doc);
}

function writeBaseplate(document: StudioDocument): Uint8Array {
  const feature = document.features.find((item) => item.kind === "baseplate");
  if (!feature || feature.kind !== "baseplate") {
    throw new Error("No baseplate available to export");
  }
  const doc = cloneTemplate(baseplateTemplate as SolidCraftDocument);
  doc.name = document.meta.title || "Baseplate";
  setParam(doc, "Grid", lengthExpr(document.gridfinity.gridSizeMm));
  setParam(doc, "Columns", countExpr(feature.unitsX));
  setParam(doc, "Rows", countExpr(feature.unitsY));
  setParam(doc, "West", lengthExpr(feature.spacerWestMm));
  setParam(doc, "East", lengthExpr(feature.spacerEastMm));
  setParam(doc, "South", lengthExpr(feature.spacerSouthMm));
  setParam(doc, "North", lengthExpr(feature.spacerNorthMm));
  return packDesign(doc);
}

/** Parametric SolidCraft design for the bin or baseplate in a document. */
export function writeSolidCraft(document: StudioDocument): Uint8Array {
  if (document.features.some((feature) => feature.kind === "binShell")) {
    return writeBin(document);
  }
  if (document.features.some((feature) => feature.kind === "baseplate")) {
    return writeBaseplate(document);
  }
  throw new Error("SolidCraft export is available for bins and baseplates");
}
