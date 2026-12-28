import type { StudioDocument } from "@gridfinity-studio/document";
import {
  occupancyForSegment,
  spacersForSegment,
  splitBaseplatePlan,
} from "@gridfinity-studio/gridfinity";
import { buildBaseplateDesign } from "./solidcraft/baseplate.js";
import { buildBinDesign } from "./solidcraft/bin.js";
import { packDesign, packSegmentZip } from "./solidcraft/serialize.js";
import {
  baseplateOf,
  binShellOf,
  translateBaseplate,
  translateBin,
} from "./solidcraft/translate.js";
import type {
  SolidCraftExport,
  SolidCraftWriteOptions,
} from "./solidcraft/types.js";

function writeBinBytes(
  document: StudioDocument,
  options: SolidCraftWriteOptions,
): SolidCraftExport {
  const feature = binShellOf(document);
  if (!feature) {
    throw new Error("No bin available to export");
  }
  if (!feature.splitToBuildPlate) {
    const built = buildBinDesign(
      document,
      feature,
      translateBin(document, feature),
      options,
    );
    return { bytes: packDesign(built.doc, built.blobs), zipped: false };
  }
  const plan = splitBaseplatePlan({
    unitsX: feature.unitsX,
    unitsY: feature.unitsY,
    buildPlateWidthMm: feature.buildPlateWidthMm,
    buildPlateDepthMm: feature.buildPlateDepthMm,
    splitToBuildPlate: true,
    profile: document.gridfinity,
  });
  if (plan.segments.length <= 1) {
    const built = buildBinDesign(
      document,
      feature,
      translateBin(document, feature),
      options,
    );
    return { bytes: packDesign(built.doc, built.blobs), zipped: false };
  }
  const segments = plan.segments.flatMap((segment) => {
    const clipped = occupancyForSegment(
      feature.occupiedCells,
      segment.originCol,
      segment.originRow,
      segment.unitsX,
      segment.unitsY,
    );
    if (clipped.empty) {
      return [];
    }
    const localFeature = {
      ...feature,
      unitsX: segment.unitsX,
      unitsY: segment.unitsY,
      occupiedCells: clipped.occupiedCells,
      splitToBuildPlate: false,
    };
    const originX = segment.originCol * document.gridfinity.gridSizeMm;
    const originY = segment.originRow * document.gridfinity.gridSizeMm;
    const segmentFootprint = translateBin(
      {
        ...document,
        features: document.features.map((item) =>
          item.kind === "binShell"
            ? {
                ...feature,
                unitsX: segment.unitsX,
                unitsY: segment.unitsY,
                occupiedCells: clipped.occupiedCells,
              }
            : item,
        ),
      },
      {
        ...feature,
        unitsX: segment.unitsX,
        unitsY: segment.unitsY,
        occupiedCells: clipped.occupiedCells,
      },
    );
    const localDoc = {
      ...document,
      features: document.features.map((item) =>
        item.kind === "binShell" ? localFeature : item,
      ),
      tools: document.tools.map((tool) => ({
        ...tool,
        transform: {
          ...tool.transform,
          translation: {
            x: tool.transform.translation.x - originX,
            y: tool.transform.translation.y - originY,
          },
        },
      })),
      arrangements: document.arrangements.map((arrangement) => ({
        ...arrangement,
        placements: arrangement.placements.map((placement) => ({
          ...placement,
          transform: {
            ...placement.transform,
            translation: {
              x: placement.transform.translation.x - originX,
              y: placement.transform.translation.y - originY,
            },
          },
        })),
      })),
    };
    const built = buildBinDesign(
      localDoc,
      localFeature,
      translateBin(localDoc, localFeature),
      {
        ...options,
        clipFootprintMm: {
          widthMm: segmentFootprint.widthMm,
          depthMm: segmentFootprint.depthMm,
        },
      },
    );
    return [
      {
        name: `bin-${segment.unitsX}x${segment.unitsY}-${segment.tileCol}-${segment.tileRow}.sc`,
        bytes: packDesign(built.doc, built.blobs),
      },
    ];
  });
  if (segments.length === 1) {
    return { bytes: segments[0]!.bytes, zipped: false };
  }
  return { bytes: packSegmentZip(segments), zipped: true };
}

function writeBaseplateBytes(document: StudioDocument): SolidCraftExport {
  const feature = baseplateOf(document);
  if (!feature) {
    throw new Error("No baseplate available to export");
  }
  const config = translateBaseplate(document, feature);
  if (!feature.splitToBuildPlate) {
    return {
      bytes: packDesign(buildBaseplateDesign(config)),
      zipped: false,
    };
  }
  const spacers = {
    westMm: feature.spacerWestMm,
    eastMm: feature.spacerEastMm,
    southMm: feature.spacerSouthMm,
    northMm: feature.spacerNorthMm,
  };
  const plan = splitBaseplatePlan({
    unitsX: feature.unitsX,
    unitsY: feature.unitsY,
    buildPlateWidthMm: feature.buildPlateWidthMm,
    buildPlateDepthMm: feature.buildPlateDepthMm,
    splitToBuildPlate: true,
    profile: document.gridfinity,
    spacers,
  });
  if (plan.segments.length <= 1) {
    return {
      bytes: packDesign(buildBaseplateDesign(config)),
      zipped: false,
    };
  }
  const segments = plan.segments.map((segment) => {
    const localSpacers = spacersForSegment(plan, segment, spacers);
    const local = {
      ...config,
      columns: segment.unitsX,
      rows: segment.unitsY,
      spacerWestMm: localSpacers.westMm,
      spacerEastMm: localSpacers.eastMm,
      spacerSouthMm: localSpacers.southMm,
      spacerNorthMm: localSpacers.northMm,
      splitToBuildPlate: false,
      title: `${config.title} ${segment.tileCol + 1}-${segment.tileRow + 1}`,
    };
    return {
      name: `baseplate-${segment.unitsX}x${segment.unitsY}-${segment.tileCol}-${segment.tileRow}.sc`,
      bytes: packDesign(buildBaseplateDesign(local)),
    };
  });
  return { bytes: packSegmentZip(segments), zipped: true };
}

/** Parametric SolidCraft design for a bin, cutout, or baseplate. */
export function writeSolidCraft(
  document: StudioDocument,
  options: SolidCraftWriteOptions = {},
): Uint8Array {
  return writeSolidCraftExport(document, options).bytes;
}

export function writeSolidCraftExport(
  document: StudioDocument,
  options: SolidCraftWriteOptions = {},
): SolidCraftExport {
  if (binShellOf(document)) {
    return writeBinBytes(document, options);
  }
  if (baseplateOf(document)) {
    return writeBaseplateBytes(document);
  }
  throw new Error("SolidCraft export needs a bin or a baseplate");
}

export type { SolidCraftWriteOptions, SolidCraftExport };
