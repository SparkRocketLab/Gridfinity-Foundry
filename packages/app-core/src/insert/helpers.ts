import type {
  Feature,
  StudioDocument,
  Tool,
  Transform2D,
} from "@gridfinity-studio/document";
import {
  buildCavitySubtractFeature,
  footprintMm,
  INSERT_POCKET_DEPTH_DEFAULT_MM,
  INSERT_POCKET_OFFSET_DEFAULT_MM,
  insertHeightFromPocketing,
  isLayoutAccessory,
  maxPocketDepthMm,
  stackingLipTaperWidthMm,
} from "@gridfinity-studio/gridfinity";
import {
  binShellFeature,
  configureBinShellCommand,
} from "../binCommands.js";
import type { Command } from "../command.js";

export const PACK_GAP_MM = 1;

type LayoutBin = Extract<Feature, { kind: "binShell" }>;

/** Usable inset from the outer footprint for packing / finger-notch placement. */
export function layoutInsetMm(
  bin: LayoutBin | undefined,
  wallThicknessMm?: number,
): number {
  if (bin?.lipDesign === "default") {
    return stackingLipTaperWidthMm();
  }
  return wallThicknessMm ?? bin?.wallThicknessMm ?? 1;
}

/**
 * When a stacking lip is present, packing happens in a reduced AABB at the
 * origin, then placements are shifted by this amount into the outer frame so
 * tools sit clear of the lip overhang.
 */
export function layoutOriginOffsetMm(bin: LayoutBin | undefined): number {
  return bin?.lipDesign === "default" ? stackingLipTaperWidthMm() : 0;
}

export function binInnerBounds(doc: StudioDocument, insetMm: number) {
  return (unitsX: number, unitsY: number) => {
    const outer = footprintMm(unitsX, unitsY, doc.gridfinity);
    return {
      widthMm: Math.max(8, outer.widthMm - 2 * insetMm),
      depthMm: Math.max(8, outer.depthMm - 2 * insetMm),
    };
  };
}

export function shiftLayout(
  doc: StudioDocument,
  shift: { x: number; y: number },
): StudioDocument {
  if (Math.abs(shift.x) < 1e-6 && Math.abs(shift.y) < 1e-6) {
    return doc;
  }
  const move = (transform: Transform2D): Transform2D => ({
    ...transform,
    translation: {
      x: transform.translation.x + shift.x,
      y: transform.translation.y + shift.y,
    },
  });
  return {
    ...doc,
    tools: doc.tools.map((tool) => ({
      ...tool,
      transform: move(tool.transform),
    })),
    arrangements: doc.arrangements.map((arr) => ({
      ...arr,
      placements: arr.placements.map((p) => ({
        ...p,
        transform: move(p.transform),
      })),
    })),
  };
}

export function applyTraceOffset(
  doc: StudioDocument,
  offsetMm: number,
): StudioDocument {
  return {
    ...doc,
    tools: doc.tools.map((tool) =>
      isLayoutAccessory(tool) ? tool : { ...tool, clearanceMm: offsetMm },
    ),
    arrangements: doc.arrangements.map((arr) => ({
      ...arr,
      clearanceMm: offsetMm,
    })),
  };
}

export function applyInsertHeight(doc: StudioDocument): StudioDocument {
  const bin = binShellFeature(doc);
  if (!bin) {
    return doc;
  }
  const pocketOffsetMm =
    bin.pocketOffsetMm ?? INSERT_POCKET_OFFSET_DEFAULT_MM;
  const { heightUnits } = insertHeightFromPocketing(
    {
      pocketDepthMm: maxPocketDepthMm(
        doc.tools.filter((tool) => !isLayoutAccessory(tool)),
        INSERT_POCKET_DEPTH_DEFAULT_MM,
      ),
      pocketOffsetMm,
    },
    doc.gridfinity,
  );
  return configureBinShellCommand({
    id: bin.id,
    heightUnits,
    pocketOffsetMm,
  }).apply(doc);
}

export function nextShapeName(tools: Tool[], base: string): string {
  const taken = new Set(tools.map((tool) => tool.name));
  if (!taken.has(base)) {
    return base;
  }
  let n = 2;
  while (taken.has(`${base} ${n}`)) {
    n += 1;
  }
  return `${base} ${n}`;
}

export function withShapePlacement(
  doc: StudioDocument,
  tool: Tool,
): StudioDocument {
  const arrangementId =
    doc.arrangements.find((arr) => arr.id === "insert-layout")?.id ??
    doc.arrangements[0]?.id;
  const placement = { toolId: tool.id, transform: tool.transform };
  if (!arrangementId) {
    return {
      ...doc,
      arrangements: [
        ...doc.arrangements,
        {
          id: "insert-layout",
          name: "Layout",
          placements: [placement],
          clearanceMm: 0,
        },
      ],
    };
  }
  return {
    ...doc,
    arrangements: doc.arrangements.map((arr) =>
      arr.id === arrangementId
        ? {
            ...arr,
            placements: [
              ...arr.placements.filter((p) => p.toolId !== tool.id),
              placement,
            ],
          }
        : arr,
    ),
  };
}

export function syncCavitiesCommand(): Command {
  return {
    id: `sync-cavities-${Date.now()}`,
    type: "SyncCavities",
    label: "Sync cavities",
    apply: (doc) => {
      const bin = binShellFeature(doc);
      if (!bin) {
        return doc;
      }
      const arrangement = doc.arrangements[0];
      const toolIds = arrangement
        ? arrangement.placements.map((p) => p.toolId)
        : doc.tools.map((t) => t.id);
      const unique = [
        ...new Set(toolIds.length > 0 ? toolIds : doc.tools.map((t) => t.id)),
      ];
      const cavities: Feature[] = unique.map((toolId) =>
        buildCavitySubtractFeature({
          id: `cavity-${toolId}`,
          parentFeatureId: bin.id,
          toolId,
        }),
      );
      return {
        ...doc,
        features: [
          ...doc.features.filter((f) => f.kind !== "cavitySubtract"),
          ...cavities,
        ],
      };
    },
    invert: (doc) => doc,
  };
}
