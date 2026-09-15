import type {
  ArrangementPlacement,
  AssetRef,
  BinFrontSide,
  BuiltinShapeKind,
  Calibration,
  DepthProfile,
  Feature,
  LipDesign,
  Measurement,
  Polygon,
  StudioDocument,
  Tool,
  Transform2D,
} from "@gridfinity-studio/document";
import {
  createEntityId,
  DEFAULT_GRIDFINITY_PROFILE,
  identityTransform2D,
  LIP_DESIGNS,
  toolInWorldSpace,
} from "@gridfinity-studio/document";
import {
  buildBinShellFeature,
  buildCavitySubtractFeature,
  clampBuildPlateMm,
  clampGridSizeMm,
  clampUnitCount,
  footprintMm,
  DEFAULT_INSERT_BUILD_PLATE_MM,
  INSERT_POCKET_DEPTH_DEFAULT_MM,
  INSERT_POCKET_OFFSET_DEFAULT_MM,
  FINGER_NOTCH_DIAMETER_MM,
  FINGER_NOTCH_LENGTH_DEFAULT_MM,
  POCKET_SHAPE_SIZE_DEFAULT_MM,
  RECTANGLE_WIDTH_DEFAULT_MM,
  RECTANGLE_DEPTH_DEFAULT_MM,
  clampInsertHeightUnits,
  clampFingerNotchDiameterMm,
  clampFingerNotchLengthMm,
  clampPocketShapeSizeMm,
  insertHeightFromPocketing,
  maxPocketDepthMm,
  pocketDepthFromProfile,
  stackingLipTaperWidthMm,
  traceOffsetMm,
  fingerNotchPolygon,
  fingerNotchDepthMm,
  fingerNotchDiameterMm,
  fingerNotchLengthMm,
  pocketShapePolygon,
  pocketShapeLabel,
  pocketShapeSizeFromOutline,
  isFingerNotch,
  isTopText,
  isLayoutAccessory,
  isBuiltinPocketShape,
  TOP_TEXT_CONTENT_DEFAULT,
  TOP_TEXT_SIZE_DEFAULT_MM,
  TOP_TEXT_EXTRUDE_MM,
  clampTopTextSizeMm,
  hasTopTextContent,
  sanitizeTopTextContent,
  topTextBoundsPolygon,
  type TraceOffsetLevel,
  type PocketShapeKind,
} from "@gridfinity-studio/gridfinity";
import { binUnitsForLayout, centerShiftForLayout, optimizeLayout, smallestPackedBin } from "@gridfinity-studio/packing";
import { commandPatchSlot, type Command } from "./command.js";

export function upsertAssetCommand(asset: AssetRef): Command {
  return {
    id: `upsert-asset-${asset.id}`,
    type: "UpsertAsset",
    label: "Add photo",
    apply: (doc) => ({
      ...doc,
      assets: [...doc.assets.filter((a) => a.id !== asset.id), asset],
    }),
    invert: (doc) => doc,
  };
}

export function upsertCalibrationCommand(calibration: Calibration): Command {
  return {
    id: `upsert-cal-${calibration.id}`,
    type: "UpsertCalibration",
    label: "Calibrate photo",
    apply: (doc) => ({
      ...doc,
      calibrations: [
        ...doc.calibrations.filter(
          (c) => c.id !== calibration.id && c.assetId !== calibration.assetId,
        ),
        calibration,
      ],
    }),
    invert: (doc) => doc,
  };
}

export function upsertMeasurementCommand(measurement: Measurement): Command {
  return {
    id: `upsert-meas-${measurement.id}`,
    type: "UpsertMeasurement",
    label: measurement.label ?? "Add measurement",
    apply: (doc) => ({
      ...doc,
      measurements: [
        ...doc.measurements.filter((m) => m.id !== measurement.id),
        measurement,
      ],
    }),
    invert: (doc) => doc,
  };
}

export function deleteMeasurementCommand(id: string): Command {
  return {
    id: `del-meas-${id}`,
    type: "DeleteMeasurement",
    label: "Delete measurement",
    apply: (doc) => ({
      ...doc,
      measurements: doc.measurements.filter((m) => m.id !== id),
    }),
    invert: (doc) => doc,
  };
}

export function upsertToolCommand(tool: Tool): Command {
  return {
    id: `upsert-tool-${tool.id}`,
    type: "UpsertTool",
    label: `Tool ${tool.name}`,
    apply: (doc) => ({
      ...doc,
      tools: [...doc.tools.filter((t) => t.id !== tool.id), tool],
    }),
    invert: (doc) => doc,
  };
}

function nextShapeName(tools: Tool[], base: string): string {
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

function withShapePlacement(doc: StudioDocument, tool: Tool): StudioDocument {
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

export function addInsertShapeCommand(
  kind: BuiltinShapeKind,
  placement?: {
    lengthMm?: number;
    transform?: Transform2D;
    diameterMm?: number;
    depthMm?: number;
    sizeMm?: number;
    widthMm?: number;
    heightMm?: number;
  },
): Command {
  const label =
    kind === "fingerNotch"
      ? "Add finger notch"
      : kind === "topText"
        ? "Add text"
        : `Add ${pocketShapeLabel(kind as PocketShapeKind)}`;
  return {
    id: `add-shape-${kind}-${Date.now()}`,
    type: "AddInsertShape",
    label,
    apply: (doc) => {
      if (kind === "topText") {
        return addInsertTopTextCommand({
          sizeMm: placement?.sizeMm,
          transform: placement?.transform,
          content: undefined,
        }).apply(doc);
      }
      const bin = doc.features.find((f) => f.kind === "binShell");
      const insetMm = layoutInsetMm(
        bin?.kind === "binShell" ? bin : undefined,
      );
      const unitsX = bin?.kind === "binShell" ? bin.unitsX : 1;
      const unitsY = bin?.kind === "binShell" ? bin.unitsY : 1;
      const inner = binInnerBounds(doc, insetMm)(unitsX, unitsY);
      const origin = layoutOriginOffsetMm(
        bin?.kind === "binShell" ? bin : undefined,
      );
      const layoutDepth = maxPocketDepthMm(
        doc.tools.filter((tool) => !isLayoutAccessory(tool)),
        INSERT_POCKET_DEPTH_DEFAULT_MM,
      );
      const transform = placement?.transform ?? {
        ...identityTransform2D(),
        translation: {
          x: origin + inner.widthMm / 2,
          y: origin + inner.depthMm / 2,
        },
      };
      const outlineId = createEntityId("outline");

      if (kind === "fingerNotch") {
        const diameter = clampFingerNotchDiameterMm(
          placement?.diameterMm ?? FINGER_NOTCH_DIAMETER_MM,
        );
        const length = clampFingerNotchLengthMm(
          placement?.lengthMm ?? FINGER_NOTCH_LENGTH_DEFAULT_MM,
          diameter,
        );
        const depth = Math.max(
          0.4,
          placement?.depthMm ?? fingerNotchDepthMm(layoutDepth),
        );
        const tool: Tool = {
          id: createEntityId("shape"),
          name: nextShapeName(doc.tools, "Finger notch"),
          outlines: [fingerNotchPolygon(outlineId, diameter, length)],
          outlineSpace: "world",
          builtinShape: kind,
          transform,
          depthProfile: { kind: "constant", depthMm: depth },
          clearanceMm: 0,
        };
        const withTool = upsertToolCommand(tool).apply(doc);
        return applyInsertHeight(
          syncCavitiesCommand().apply(withShapePlacement(withTool, tool)),
        );
      }

      const pocketKind = kind as PocketShapeKind;
      const sizeMm = clampPocketShapeSizeMm(
        placement?.sizeMm ??
          placement?.diameterMm ??
          POCKET_SHAPE_SIZE_DEFAULT_MM,
      );
      const widthMm = clampPocketShapeSizeMm(
        placement?.widthMm ??
          (pocketKind === "rectangle"
            ? RECTANGLE_WIDTH_DEFAULT_MM
            : sizeMm),
      );
      const heightMm = clampPocketShapeSizeMm(
        placement?.heightMm ??
          (pocketKind === "rectangle"
            ? RECTANGLE_DEPTH_DEFAULT_MM
            : sizeMm),
      );
      const depth = Math.max(0.4, placement?.depthMm ?? layoutDepth);
      const tool: Tool = {
        id: createEntityId("shape"),
        name: nextShapeName(doc.tools, pocketShapeLabel(pocketKind)),
        outlines: [
          pocketShapePolygon(pocketKind, outlineId, {
            sizeMm,
            widthMm,
            depthMm: heightMm,
          }),
        ],
        outlineSpace: "world",
        builtinShape: kind,
        transform,
        depthProfile: { kind: "constant", depthMm: depth },
        clearanceMm:
          doc.arrangements.find((a) => a.id === "insert-layout")?.clearanceMm ??
          traceOffsetMm("small"),
      };
      const withTool = upsertToolCommand(tool).apply(doc);
      return applyInsertHeight(
        syncCavitiesCommand().apply(withShapePlacement(withTool, tool)),
      );
    },
    invert: (doc) => doc,
  };
}

export function setPocketShapeSizeCommand(
  toolId: string,
  size: { sizeMm?: number; widthMm?: number; heightMm?: number },
): Command {
  return {
    id: `pocket-shape-size-${toolId}`,
    type: "SetPocketShapeSize",
    label: "Set shape size",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((tool) => {
        if (tool.id !== toolId || !isBuiltinPocketShape(tool)) {
          return tool;
        }
        const kind = tool.builtinShape as PocketShapeKind;
        const current = pocketShapeSizeFromOutline(
          kind,
          tool.outlines[0]?.points ?? [],
        );
        const outlineId = tool.outlines[0]?.id ?? createEntityId("outline");
        return {
          ...tool,
          outlines: [
            pocketShapePolygon(kind, outlineId, {
              sizeMm: size.sizeMm ?? current.sizeMm,
              widthMm: size.widthMm ?? current.widthMm,
              depthMm: size.heightMm ?? current.depthMm,
            }),
          ],
        };
      }),
    }),
    invert: (doc) => doc,
  };
}

export function setPocketShapeDepthCommand(
  toolId: string,
  depthMm: number,
): Command {
  const depth = Math.max(0.4, depthMm);
  return {
    id: `pocket-shape-depth-${toolId}`,
    type: "SetPocketShapeDepth",
    label: `Shape depth ${depth} mm`,
    apply: (doc) =>
      applyInsertHeight({
        ...doc,
        tools: doc.tools.map((tool) =>
          tool.id === toolId && isBuiltinPocketShape(tool)
            ? { ...tool, depthProfile: { kind: "constant", depthMm: depth } }
            : tool,
        ),
      }),
    invert: (doc) => doc,
  };
}

export function addInsertTopTextCommand(options?: {
  content?: string;
  sizeMm?: number;
  transform?: Transform2D;
}): Command {
  const content = sanitizeTopTextContent(
    options?.content ?? TOP_TEXT_CONTENT_DEFAULT,
  );
  const sizeMm = clampTopTextSizeMm(
    options?.sizeMm ?? TOP_TEXT_SIZE_DEFAULT_MM,
  );
  return {
    id: `add-top-text-${Date.now()}`,
    type: "AddInsertTopText",
    label: "Add text",
    apply: (doc) => {
      const bin = doc.features.find((f) => f.kind === "binShell");
      const insetMm = layoutInsetMm(
        bin?.kind === "binShell" ? bin : undefined,
      );
      const unitsX = bin?.kind === "binShell" ? bin.unitsX : 1;
      const unitsY = bin?.kind === "binShell" ? bin.unitsY : 1;
      const inner = binInnerBounds(doc, insetMm)(unitsX, unitsY);
      const origin = layoutOriginOffsetMm(
        bin?.kind === "binShell" ? bin : undefined,
      );
      const transform = options?.transform ?? {
        ...identityTransform2D(),
        translation: {
          x: origin + inner.widthMm / 2,
          y: origin + Math.min(inner.depthMm * 0.18, 14),
        },
      };
      const outlineId = createEntityId("outline");
      const displayName = hasTopTextContent(content)
        ? content.trim()
        : "Text";
      const tool: Tool = {
        id: createEntityId("shape"),
        name: nextShapeName(doc.tools, displayName),
        outlines: [topTextBoundsPolygon(outlineId, content, sizeMm)],
        outlineSpace: "world",
        builtinShape: "topText",
        topText: { content, sizeMm },
        transform,
        depthProfile: { kind: "constant", depthMm: TOP_TEXT_EXTRUDE_MM },
        clearanceMm: 0,
      };
      const withTool = upsertToolCommand(tool).apply(doc);
      return syncCavitiesCommand().apply(withShapePlacement(withTool, tool));
    },
    invert: (doc) => doc,
  };
}

export function setTopTextContentCommand(
  toolId: string,
  content: string,
): Command {
  const nextContent = sanitizeTopTextContent(content);
  return {
    id: `top-text-content-${toolId}`,
    type: "SetTopTextContent",
    label: "Edit text",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((tool) => {
        if (tool.id !== toolId || !isTopText(tool)) {
          return tool;
        }
        const sizeMm = clampTopTextSizeMm(
          tool.topText?.sizeMm ?? TOP_TEXT_SIZE_DEFAULT_MM,
        );
        const outlineId = tool.outlines[0]?.id ?? createEntityId("outline");
        const displayName = hasTopTextContent(nextContent)
          ? nextContent.trim()
          : "Text";
        return {
          ...tool,
          name: displayName,
          topText: { content: nextContent, sizeMm },
          outlines: [topTextBoundsPolygon(outlineId, nextContent, sizeMm)],
        };
      }),
    }),
    invert: (doc) => doc,
  };
}

export function setTopTextSizeCommand(toolId: string, sizeMm: number): Command {
  const nextSize = clampTopTextSizeMm(sizeMm);
  return {
    id: `top-text-size-${toolId}`,
    type: "SetTopTextSize",
    label: `Text size ${nextSize} mm`,
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((tool) => {
        if (tool.id !== toolId || !isTopText(tool)) {
          return tool;
        }
        const content = sanitizeTopTextContent(
          tool.topText?.content ?? tool.name,
        );
        const outlineId = tool.outlines[0]?.id ?? createEntityId("outline");
        return {
          ...tool,
          topText: { content, sizeMm: nextSize },
          outlines: [topTextBoundsPolygon(outlineId, content, nextSize)],
        };
      }),
    }),
    invert: (doc) => doc,
  };
}

function fingerNotchToolDiameterMm(tool: Tool): number {
  return clampFingerNotchDiameterMm(
    fingerNotchDiameterMm(tool.outlines[0]?.points ?? []),
  );
}

export function setFingerNotchLengthCommand(
  toolId: string,
  lengthMm: number,
): Command {
  return {
    id: `finger-notch-length-${toolId}`,
    type: "SetFingerNotchLength",
    label: `Finger notch ${clampFingerNotchLengthMm(lengthMm)} mm`,
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((tool) => {
        if (tool.id !== toolId || tool.builtinShape !== "fingerNotch") {
          return tool;
        }
        const diameter = fingerNotchToolDiameterMm(tool);
        const length = clampFingerNotchLengthMm(lengthMm, diameter);
        const outlineId = tool.outlines[0]?.id ?? createEntityId("outline");
        return {
          ...tool,
          outlines: [fingerNotchPolygon(outlineId, diameter, length)],
        };
      }),
    }),
    invert: (doc) => doc,
  };
}

export function setFingerNotchDiameterCommand(
  toolId: string,
  diameterMm: number,
): Command {
  const diameter = clampFingerNotchDiameterMm(diameterMm);
  return {
    id: `finger-notch-diameter-${toolId}`,
    type: "SetFingerNotchDiameter",
    label: `Finger notch diameter ${diameter} mm`,
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((tool) => {
        if (tool.id !== toolId || tool.builtinShape !== "fingerNotch") {
          return tool;
        }
        const outlineId = tool.outlines[0]?.id ?? createEntityId("outline");
        const length = fingerNotchLengthMm(tool.outlines[0]?.points ?? []);
        return {
          ...tool,
          outlines: [fingerNotchPolygon(outlineId, diameter, length)],
        };
      }),
    }),
    invert: (doc) => doc,
  };
}

export function setFingerNotchDepthCommand(
  toolId: string,
  depthMm: number,
): Command {
  const depth = Math.max(0.4, depthMm);
  return {
    id: `finger-notch-depth-${toolId}`,
    type: "SetFingerNotchDepth",
    label: `Finger notch depth ${depth} mm`,
    apply: (doc) =>
      applyInsertHeight({
        ...doc,
        tools: doc.tools.map((tool) =>
          tool.id === toolId && tool.builtinShape === "fingerNotch"
            ? { ...tool, depthProfile: { kind: "constant", depthMm: depth } }
            : tool,
        ),
      }),
    invert: (doc) => doc,
  };
}

export function setFingerNotchSlotCommand(
  toolId: string,
  lengthMm: number,
  transform: Transform2D,
): Command {
  return {
    id: `finger-notch-slot-${toolId}`,
    type: "SetFingerNotchSlot",
    label: "Resize finger notch",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((tool) => {
        if (tool.id !== toolId || tool.builtinShape !== "fingerNotch") {
          return tool;
        }
        const diameter = fingerNotchToolDiameterMm(tool);
        const length = clampFingerNotchLengthMm(lengthMm, diameter);
        const outlineId = tool.outlines[0]?.id ?? createEntityId("outline");
        return {
          ...tool,
          outlines: [fingerNotchPolygon(outlineId, diameter, length)],
          transform,
        };
      }),
      arrangements: doc.arrangements.map((arr) => ({
        ...arr,
        placements: arr.placements.map((p) =>
          p.toolId === toolId ? { ...p, transform } : p,
        ),
      })),
    }),
    invert: (doc) => doc,
  };
}

export function deleteToolCommand(toolId: string): Command {
  return {
    id: `del-tool-${toolId}`,
    type: "DeleteTool",
    label: "Delete tool",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.filter((t) => t.id !== toolId),
      arrangements: doc.arrangements.map((arr) => ({
        ...arr,
        placements: arr.placements.filter((p) => p.toolId !== toolId),
      })),
      features: doc.features.filter(
        (f) => !(f.kind === "cavitySubtract" && f.toolId === toolId),
      ),
    }),
    invert: (doc) => doc,
  };
}

export function setToolTransformCommand(
  toolId: string,
  transform: Transform2D,
): Command {
  return {
    id: `tool-xf-${toolId}`,
    type: "SetToolTransform",
    label: "Move tool",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((t) => (t.id === toolId ? { ...t, transform } : t)),
      arrangements: doc.arrangements.map((arr) => ({
        ...arr,
        placements: arr.placements.map((p) =>
          p.toolId === toolId ? { ...p, transform } : p,
        ),
      })),
    }),
    invert: (doc) => doc,
  };
}

export function setToolNameCommand(toolId: string, name: string): Command {
  return {
    id: `tool-name-${toolId}`,
    type: "SetToolName",
    label: "Rename tool",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((t) => (t.id === toolId ? { ...t, name } : t)),
    }),
    invert: (doc) => doc,
  };
}

export function setToolDepthCommand(
  toolId: string,
  profile: DepthProfile,
): Command {
  return {
    id: `tool-depth-${toolId}`,
    type: "SetToolDepth",
    label: "Set pocket depth",
    apply: (doc) =>
      applyInsertHeight({
        ...doc,
        tools: doc.tools.map((t) =>
          t.id === toolId ? { ...t, depthProfile: profile } : t,
        ),
      }),
    invert: (doc) => doc,
  };
}

export function setToolClearanceCommand(
  toolId: string,
  clearanceMm: number,
): Command {
  return {
    id: `tool-clr-${toolId}`,
    type: "SetToolClearance",
    label: "Set clearance",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((t) =>
        t.id === toolId ? { ...t, clearanceMm } : t,
      ),
    }),
    invert: (doc) => doc,
  };
}

export function setToolOutlinesCommand(
  toolId: string,
  outlines: Polygon[],
): Command {
  return {
    id: `tool-out-${toolId}`,
    type: "SetToolOutlines",
    label: "Edit outline",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((t) => (t.id === toolId ? { ...t, outlines } : t)),
    }),
    invert: (doc) => doc,
  };
}

export function duplicateToolCommand(toolId: string): Command {
  return {
    id: `dup-tool-${toolId}-${Date.now()}`,
    type: "DuplicateTool",
    label: "Duplicate tool",
    apply: (doc) => {
      const src = doc.tools.find((t) => t.id === toolId);
      if (!src) {
        return doc;
      }
      const copy: Tool = {
        ...src,
        id: createEntityId("tool"),
        name: `${src.name} copy`,
        transform: {
          ...src.transform,
          translation: {
            x: src.transform.translation.x + 8,
            y: src.transform.translation.y + 8,
          },
        },
        outlines: src.outlines.map((o) => ({
          ...o,
          id: createEntityId("poly"),
          points: o.points.map((p) => ({ ...p })),
        })),
      };
      return { ...doc, tools: [...doc.tools, copy] };
    },
    invert: (doc) => doc,
  };
}

export function mirrorToolCommand(toolId: string): Command {
  return {
    id: `mirror-tool-${toolId}`,
    type: "MirrorTool",
    label: "Mirror tool",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((t) =>
        t.id === toolId
          ? {
              ...t,
              transform: { ...t.transform, mirrored: !t.transform.mirrored },
            }
          : t,
      ),
    }),
    invert: (doc) => doc,
  };
}

export function rotateToolCommand(toolId: string, deltaDeg: number): Command {
  return {
    id: `rot-tool-${toolId}-${deltaDeg}`,
    type: "RotateTool",
    label: `Rotate ${deltaDeg}°`,
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((t) =>
        t.id === toolId
          ? {
              ...t,
              transform: {
                ...t.transform,
                rotationDeg: t.transform.rotationDeg + deltaDeg,
              },
            }
          : t,
      ),
    }),
    invert: (doc) => doc,
  };
}

export function scaleToolCommand(toolId: string, factor: number): Command {
  return {
    id: `scale-tool-${toolId}`,
    type: "ScaleTool",
    label: "Scale tool",
    apply: (doc) => ({
      ...doc,
      tools: doc.tools.map((t) =>
        t.id === toolId
          ? {
              ...t,
              transform: {
                ...t.transform,
                scale: {
                  x: t.transform.scale.x * factor,
                  y: t.transform.scale.y * factor,
                },
              },
            }
          : t,
      ),
    }),
    invert: (doc) => doc,
  };
}

export type ConfigureBinShellOptions = {
  id?: string;
  unitsX?: number;
  unitsY?: number;
  heightUnits?: number;
  wallThicknessMm?: number;
  interiorWallThicknessMm?: number;
  compartmentsX?: number;
  compartmentsY?: number;
  binStyle?: import("@gridfinity-studio/document").BinStyle;
  lipDesign?: LipDesign;
  magnets?: boolean;
  screws?: boolean;
  labelSlot?: boolean;
  labelStyle?: import("@gridfinity-studio/document").BinLabelStyle;
  labelLengthMm?: number;
  frontSide?: BinFrontSide;
  pocketOffsetMm?: number;
  customGrid?: boolean;
  customGridSize?: boolean;
  splitToBuildPlate?: boolean;
  buildPlateWidthMm?: number;
  buildPlateDepthMm?: number;
  /**
   * When true, replace every binShell with this one (legacy Cutout behavior).
   * Default updates / creates a single bin by id and leaves other bins alone.
   */
  replaceAllBins?: boolean;
};

function normalizeLipDesign(value: unknown): LipDesign {
  return LIP_DESIGNS.includes(value as LipDesign)
    ? (value as LipDesign)
    : "default";
}

export function configureBinShellCommand(
  options: ConfigureBinShellOptions,
): Command {
  const binId = options.id ?? "insert-bin";
  return {
    id: `cfg-bin-${binId}-${commandPatchSlot(options, ["id", "replaceAllBins"])}`,
    type: "ConfigureBinShell",
    label: "Configure bin",
    apply: (doc) => {
      const existing =
        (options.id
          ? doc.features.find(
              (f) => f.kind === "binShell" && f.id === options.id,
            )
          : undefined) ?? doc.features.find((f) => f.kind === "binShell");
      const existingBin = existing?.kind === "binShell" ? existing : undefined;
      const unitsX = clampUnitCount(
        options.unitsX ?? existingBin?.unitsX ?? 2,
      );
      const unitsY = clampUnitCount(
        options.unitsY ?? existingBin?.unitsY ?? 1,
      );
      const heightUnits = clampInsertHeightUnits(
        options.heightUnits ?? existingBin?.heightUnits ?? 6,
        20,
      );
      const feature = buildBinShellFeature({
        id: options.id ?? existing?.id ?? "insert-bin",
        unitsX,
        unitsY,
        heightUnits,
        magnets:
          options.magnets ??
          (existing?.kind === "binShell" ? existing.magnets : false),
        screws:
          options.screws ??
          (existing?.kind === "binShell" ? existing.screws : false),
        labelSlot:
          options.labelSlot ??
          (existing?.kind === "binShell" ? existing.labelSlot : false),
        labelStyle:
          options.labelStyle ??
          (existing?.kind === "binShell" ? existing.labelStyle : "tape12"),
        labelLengthMm:
          options.labelLengthMm ??
          (existing?.kind === "binShell" ? existing.labelLengthMm : 0),
        frontSide:
          options.frontSide ??
          (existing?.kind === "binShell" ? existing.frontSide : "south"),
        lipDesign:
          options.lipDesign ??
          (existing?.kind === "binShell"
            ? normalizeLipDesign(existing.lipDesign)
            : "default"),
        wallThicknessMm:
          options.wallThicknessMm ??
          (existing?.kind === "binShell" ? existing.wallThicknessMm : undefined),
        interiorWallThicknessMm:
          options.interiorWallThicknessMm ??
          (existing?.kind === "binShell"
            ? existing.interiorWallThicknessMm
            : undefined),
        compartmentsX:
          options.compartmentsX ??
          (existing?.kind === "binShell" ? existing.compartmentsX : 1),
        compartmentsY:
          options.compartmentsY ??
          (existing?.kind === "binShell" ? existing.compartmentsY : 1),
        binStyle:
          options.binStyle ??
          (existing?.kind === "binShell" ? existing.binStyle : "normal"),
        pocketOffsetMm:
          options.pocketOffsetMm ??
          (existing?.kind === "binShell"
            ? existing.pocketOffsetMm
            : INSERT_POCKET_OFFSET_DEFAULT_MM),
        customGrid:
          options.customGrid ??
          (existing?.kind === "binShell" ? existing.customGrid : false),
        customGridSize:
          options.customGridSize ??
          (existing?.kind === "binShell" ? existing.customGridSize : false),
        splitToBuildPlate:
          options.splitToBuildPlate ??
          (existing?.kind === "binShell" ? existing.splitToBuildPlate : false),
        buildPlateWidthMm:
          options.buildPlateWidthMm ??
          (existing?.kind === "binShell"
            ? existing.buildPlateWidthMm
            : DEFAULT_INSERT_BUILD_PLATE_MM),
        buildPlateDepthMm:
          options.buildPlateDepthMm ??
          (existing?.kind === "binShell"
            ? existing.buildPlateDepthMm
            : DEFAULT_INSERT_BUILD_PLATE_MM),
      });
      if (options.replaceAllBins === true) {
        return {
          ...doc,
          features: [
            feature,
            ...doc.features.filter((f) => f.kind !== "binShell"),
          ],
        };
      }
      if (existing?.kind === "binShell") {
        return {
          ...doc,
          features: doc.features.map((f) =>
            f.id === existing.id ? feature : f,
          ),
        };
      }
      return { ...doc, features: [...doc.features, feature] };
    },
    invert: (doc) => doc,
  };
}

export function setInsertLipDesignCommand(lipDesign: LipDesign): Command {
  const next = normalizeLipDesign(lipDesign);
  return {
    id: `lip-design-${Date.now()}`,
    type: "SetInsertLipDesign",
    label: next === "default" ? "Lip design: Default" : "Lip design: None",
    apply: (doc) => {
      const bin = doc.features.find((f) => f.kind === "binShell");
      if (!bin || bin.kind !== "binShell") {
        return doc;
      }
      const updated = configureBinShellCommand({
        id: bin.id,
        unitsX: bin.unitsX,
        unitsY: bin.unitsY,
        heightUnits: bin.heightUnits,
        wallThicknessMm: bin.wallThicknessMm,
        lipDesign: next,
        pocketOffsetMm: bin.pocketOffsetMm,
        customGrid: bin.customGrid,
        customGridSize: bin.customGridSize,
        splitToBuildPlate: bin.splitToBuildPlate,
        buildPlateWidthMm: bin.buildPlateWidthMm,
        buildPlateDepthMm: bin.buildPlateDepthMm,
      }).apply(doc);
      const arrangement =
        updated.arrangements.find((arr) => arr.targetFeatureId === bin.id) ??
        updated.arrangements[0];
      const clearanceMm =
        arrangement?.clearanceMm ??
        updated.tools.find((tool) => !isLayoutAccessory(tool))?.clearanceMm ??
        traceOffsetMm("small");
      return prepareInsertLayoutCommand({
        arrangementId: arrangement?.id ?? "insert-layout",
        clearanceMm,
      }).apply(updated);
    },
    invert: (doc) => doc,
  };
}

export function setArrangementPlacementsCommand(
  arrangementId: string,
  placements: ArrangementPlacement[],
): Command {
  return {
    id: `arr-place-${arrangementId}`,
    type: "SetArrangementPlacements",
    label: "Update layout",
    apply: (doc) => ({
      ...doc,
      arrangements: doc.arrangements.map((arr) =>
        arr.id === arrangementId ? { ...arr, placements } : arr,
      ),
      tools: doc.tools.map((tool) => {
        const p = placements.find((pl) => pl.toolId === tool.id);
        return p ? { ...tool, transform: p.transform } : tool;
      }),
    }),
    invert: (doc) => doc,
  };
}

export function syncCavitiesCommand(): Command {
  return {
    id: `sync-cavities-${Date.now()}`,
    type: "SyncCavities",
    label: "Sync cavities",
    apply: (doc) => {
      const bin = doc.features.find((f) => f.kind === "binShell");
      if (!bin) {
        return doc;
      }
      const arrangement = doc.arrangements[0];
      const toolIds = arrangement
        ? arrangement.placements.map((p) => p.toolId)
        : doc.tools.map((t) => t.id);
      const unique = [...new Set(toolIds.length > 0 ? toolIds : doc.tools.map((t) => t.id))];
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

export function optimizeLayoutCommand(options: {
  arrangementId: string;
  bounds: { widthMm: number; depthMm: number };
  clearanceMm: number;
}): Command {
  return {
    id: `pack-${Date.now()}`,
    type: "OptimizeLayout",
    label: "Auto-place tools",
    apply: (doc) => {
      const packable = doc.tools
        .filter((tool) => !isLayoutAccessory(tool))
        .map((tool) => toolInWorldSpace(tool, doc.calibrations));
      const result = optimizeLayout({
        tools: packable,
        bounds: options.bounds,
        clearanceMm: options.clearanceMm,
      });
      const next: StudioDocument = {
        ...doc,
        arrangements: doc.arrangements.map((arr) =>
          arr.id === options.arrangementId
            ? {
                ...arr,
                placements: result.placements,
                clearanceMm: options.clearanceMm,
              }
            : arr,
        ),
        tools: doc.tools.map((tool) => {
          const p = result.placements.find((pl) => pl.toolId === tool.id);
          return p ? { ...tool, transform: p.transform } : tool;
        }),
      };
      return syncCavitiesCommand().apply(next);
    },
    invert: (doc) => doc,
  };
}

const PACK_GAP_MM = 1;

type LayoutBin = Extract<Feature, { kind: "binShell" }>;

/** Usable inset from the outer footprint for packing / finger-notch placement. */
function layoutInsetMm(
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
function layoutOriginOffsetMm(bin: LayoutBin | undefined): number {
  return bin?.lipDesign === "default" ? stackingLipTaperWidthMm() : 0;
}

function binInnerBounds(doc: StudioDocument, insetMm: number) {
  return (unitsX: number, unitsY: number) => {
    const outer = footprintMm(unitsX, unitsY, doc.gridfinity);
    return {
      widthMm: Math.max(8, outer.widthMm - 2 * insetMm),
      depthMm: Math.max(8, outer.depthMm - 2 * insetMm),
    };
  };
}

function shiftLayout(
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

function applyTraceOffset(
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

function applyInsertHeight(doc: StudioDocument): StudioDocument {
  const bin = doc.features.find((f) => f.kind === "binShell");
  if (!bin || bin.kind !== "binShell") {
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
    unitsX: bin.unitsX,
    unitsY: bin.unitsY,
    heightUnits,
    wallThicknessMm: bin.wallThicknessMm,
    pocketOffsetMm,
  }).apply(doc);
}

export function setAllToolsPocketDepthCommand(depthMm: number): Command {
  const nextDepth = Math.max(0.4, depthMm);
  return {
    id: `all-pocket-depth-${Date.now()}`,
    type: "SetAllToolsPocketDepth",
    label: "Set pocket depth",
    apply: (doc) => {
      const layoutDepth = maxPocketDepthMm(
        doc.tools.filter((tool) => !isLayoutAccessory(tool)),
        INSERT_POCKET_DEPTH_DEFAULT_MM,
      );
      const defaultNotchDepth = fingerNotchDepthMm(layoutDepth);
      return applyInsertHeight({
        ...doc,
        tools: doc.tools.map((tool) => {
          if (isTopText(tool)) {
            return tool;
          }
          if (isFingerNotch(tool)) {
            const current = pocketDepthFromProfile(
              tool.depthProfile,
              defaultNotchDepth,
            );
            const keepCustom = Math.abs(current - defaultNotchDepth) > 1e-6;
            return {
              ...tool,
              depthProfile: {
                kind: "constant",
                depthMm: keepCustom
                  ? current
                  : fingerNotchDepthMm(nextDepth),
              },
            };
          }
          return {
            ...tool,
            depthProfile: { kind: "constant", depthMm: nextDepth },
          };
        }),
      });
    },
    invert: (doc) => doc,
  };
}

export function setInsertPocketOffsetCommand(pocketOffsetMm: number): Command {
  const offset = Math.max(0, pocketOffsetMm);
  return {
    id: `pocket-offset-${Date.now()}`,
    type: "SetInsertPocketOffset",
    label: "Set pocket offset",
    apply: (doc) => {
      const bin = doc.features.find((f) => f.kind === "binShell");
      if (!bin || bin.kind !== "binShell") {
        return doc;
      }
      return applyInsertHeight(
        configureBinShellCommand({
          id: bin.id,
          unitsX: bin.unitsX,
          unitsY: bin.unitsY,
          heightUnits: bin.heightUnits,
          wallThicknessMm: bin.wallThicknessMm,
          pocketOffsetMm: offset,
        }).apply(doc),
      );
    },
    invert: (doc) => doc,
  };
}

export function setTraceOffsetCommand(level: TraceOffsetLevel): Command {
  const offsetMm = traceOffsetMm(level);
  return {
    id: `trace-offset-${level}`,
    type: "SetTraceOffset",
    label: `Trace offset ${level}`,
    apply: (doc) =>
      autosizeInsertBinCommand().apply(applyTraceOffset(doc, offsetMm)),
    invert: (doc) => doc,
  };
}

export function autosizeInsertBinCommand(): Command {
  return {
    id: `autosize-bin-${Date.now()}`,
    type: "AutosizeInsertBin",
    label: "Autosize bin",
    apply: (doc) => {
      const existing = doc.features.find((f) => f.kind === "binShell");
      if (!existing || existing.kind !== "binShell") {
        return doc;
      }
      if (existing.customGrid) {
        return applyInsertHeight(doc);
      }
      const insetMm = layoutInsetMm(existing);
      const worldTools = doc.tools.map((tool) => {
        const world = toolInWorldSpace(tool, doc.calibrations);
        return { ...world, clearanceMm: tool.clearanceMm ?? 0 };
      });
      const sized = binUnitsForLayout({
        tools: worldTools,
        maxUnits: 12,
        boundsFor: binInnerBounds(doc, insetMm),
      });
      const shifted = shiftLayout(doc, sized.shift);
      const pocketOffsetMm =
        existing.pocketOffsetMm ?? INSERT_POCKET_OFFSET_DEFAULT_MM;
      const { heightUnits } = insertHeightFromPocketing(
        {
          pocketDepthMm: maxPocketDepthMm(
            shifted.tools,
            INSERT_POCKET_DEPTH_DEFAULT_MM,
          ),
          pocketOffsetMm,
        },
        doc.gridfinity,
      );
      return syncCavitiesCommand().apply(
        configureBinShellCommand({
          id: existing.id,
          unitsX: sized.unitsX,
          unitsY: sized.unitsY,
          heightUnits,
          wallThicknessMm: existing.wallThicknessMm,
          lipDesign: existing.lipDesign,
          pocketOffsetMm,
        }).apply(shifted),
      );
    },
    invert: (doc) => doc,
  };
}

export function fitBinToToolsCommand(options: {
  gridSizeMm: number;
  wallThicknessMm: number;
}): Command {
  return prepareInsertLayoutCommand({
    arrangementId: "insert-layout",
    clearanceMm: traceOffsetMm("small"),
    wallThicknessMm: options.wallThicknessMm,
  });
}

export function prepareInsertLayoutCommand(options: {
  arrangementId: string;
  clearanceMm: number;
  wallThicknessMm?: number;
  pocketOffsetMm?: number;
}): Command {
  return {
    id: `prepare-layout-${Date.now()}`,
    type: "PrepareInsertLayout",
    label: "Layout tools on bin",
    apply: (doc) => {
      const existing = doc.features.find((f) => f.kind === "binShell");
      const wallThicknessMm =
        options.wallThicknessMm ??
        (existing?.kind === "binShell" ? existing.wallThicknessMm : 1);
      const insetMm = layoutInsetMm(
        existing?.kind === "binShell" ? existing : undefined,
        wallThicknessMm,
      );
      const origin = layoutOriginOffsetMm(
        existing?.kind === "binShell" ? existing : undefined,
      );
      const pocketOffsetMm =
        options.pocketOffsetMm ??
        (existing?.kind === "binShell"
          ? existing.pocketOffsetMm
          : INSERT_POCKET_OFFSET_DEFAULT_MM) ??
        INSERT_POCKET_OFFSET_DEFAULT_MM;
      const offsetMm = options.clearanceMm;
      const worldTools = doc.tools
        .filter((tool) => !isLayoutAccessory(tool))
        .map((tool) => ({
          ...toolInWorldSpace(tool, doc.calibrations),
          clearanceMm: offsetMm,
        }));
      const lockedGrid =
        existing?.kind === "binShell" && existing.customGrid === true
          ? { unitsX: existing.unitsX, unitsY: existing.unitsY }
          : null;
      const packed =
        worldTools.length === 0
          ? {
              unitsX: existing?.kind === "binShell" ? existing.unitsX : 1,
              unitsY: existing?.kind === "binShell" ? existing.unitsY : 1,
              placements: [] as ArrangementPlacement[],
              fitted: true,
            }
          : lockedGrid
            ? (() => {
                const inner = binInnerBounds(
                  doc,
                  insetMm,
                )(lockedGrid.unitsX, lockedGrid.unitsY);
                const result = optimizeLayout({
                  tools: worldTools,
                  bounds: inner,
                  clearanceMm: PACK_GAP_MM,
                });
                return {
                  unitsX: lockedGrid.unitsX,
                  unitsY: lockedGrid.unitsY,
                  placements: result.placements,
                  fitted: result.fitted,
                };
              })()
            : smallestPackedBin({
                tools: worldTools,
                clearanceMm: PACK_GAP_MM,
                maxUnits: 12,
                boundsFor: binInnerBounds(doc, insetMm),
              });
      const inner = binInnerBounds(doc, insetMm)(
        packed.unitsX,
        packed.unitsY,
      );
      const placed = worldTools.map((tool) => {
        const p = packed.placements.find((pl) => pl.toolId === tool.id);
        return p ? { ...tool, transform: p.transform } : tool;
      });
      const center = centerShiftForLayout(placed, inner);
      const packedPlacements = packed.placements.map((p) => ({
        ...p,
        transform: {
          ...p.transform,
          translation: {
            x: p.transform.translation.x + center.x + origin,
            y: p.transform.translation.y + center.y + origin,
          },
        },
      }));
      const shapePlacements: ArrangementPlacement[] = doc.tools
        .filter((tool) => isLayoutAccessory(tool))
        .map((tool) => ({
          toolId: tool.id,
          transform: tool.transform,
        }));
      const placements = [...packedPlacements, ...shapePlacements];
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
      const sized = configureBinShellCommand({
        id: existing?.id,
        unitsX: packed.unitsX,
        unitsY: packed.unitsY,
        heightUnits,
        wallThicknessMm,
        lipDesign:
          existing?.kind === "binShell" ? existing.lipDesign : undefined,
        pocketOffsetMm,
        customGrid: lockedGrid !== null,
      }).apply(doc);
      const next: StudioDocument = {
        ...sized,
        arrangements: sized.arrangements.map((arr) =>
          arr.id === options.arrangementId
            ? {
                ...arr,
                placements,
                clearanceMm: offsetMm,
              }
            : { ...arr, clearanceMm: offsetMm },
        ),
        tools: sized.tools.map((tool) => {
          const p = placements.find((pl) => pl.toolId === tool.id);
          return {
            ...tool,
            clearanceMm: isLayoutAccessory(tool) ? 0 : offsetMm,
            transform: p ? p.transform : tool.transform,
          };
        }),
      };
      return syncCavitiesCommand().apply(next);
    },
    invert: (doc) => doc,
  };
}

export function setInsertGridUnitsCommand(
  unitsX: number,
  unitsY: number,
): Command {
  return {
    id: "insert-grid-units",
    type: "SetInsertGridUnits",
    label: `Grid ${clampUnitCount(unitsX)}×${clampUnitCount(unitsY)}`,
    apply: (doc) => {
      const bin = doc.features.find((f) => f.kind === "binShell");
      const next = configureBinShellCommand({
        id: bin?.kind === "binShell" ? bin.id : "insert-bin",
        unitsX,
        unitsY,
        heightUnits: bin?.kind === "binShell" ? bin.heightUnits : 1,
        wallThicknessMm:
          bin?.kind === "binShell" ? bin.wallThicknessMm : undefined,
        pocketOffsetMm:
          bin?.kind === "binShell" ? bin.pocketOffsetMm : undefined,
        customGrid: true,
      }).apply(doc);
      return applyInsertHeight(next);
    },
    invert: (doc) => doc,
  };
}

export function setInsertCustomGridCommand(enabled: boolean): Command {
  return {
    id: `insert-custom-grid-${enabled ? "on" : "off"}`,
    type: "SetInsertCustomGrid",
    label: enabled ? "Custom grid on" : "Custom grid off",
    apply: (doc) => {
      const bin = doc.features.find((f) => f.kind === "binShell");
      const next = configureBinShellCommand({
        id: bin?.kind === "binShell" ? bin.id : "insert-bin",
        unitsX: bin?.kind === "binShell" ? bin.unitsX : 1,
        unitsY: bin?.kind === "binShell" ? bin.unitsY : 1,
        heightUnits: bin?.kind === "binShell" ? bin.heightUnits : 1,
        wallThicknessMm:
          bin?.kind === "binShell" ? bin.wallThicknessMm : undefined,
        pocketOffsetMm:
          bin?.kind === "binShell" ? bin.pocketOffsetMm : undefined,
        customGrid: enabled,
      }).apply(doc);
      return enabled ? next : autosizeInsertBinCommand().apply(next);
    },
    invert: (doc) => doc,
  };
}

function patchBinShell(
  doc: StudioDocument,
  patch: Partial<ConfigureBinShellOptions>,
): StudioDocument {
  const bin = doc.features.find((f) => f.kind === "binShell");
  return configureBinShellCommand({
    id: bin?.kind === "binShell" ? bin.id : "insert-bin",
    unitsX: bin?.kind === "binShell" ? bin.unitsX : 1,
    unitsY: bin?.kind === "binShell" ? bin.unitsY : 1,
    heightUnits: bin?.kind === "binShell" ? bin.heightUnits : 1,
    wallThicknessMm: bin?.kind === "binShell" ? bin.wallThicknessMm : undefined,
    lipDesign: bin?.kind === "binShell" ? bin.lipDesign : undefined,
    pocketOffsetMm: bin?.kind === "binShell" ? bin.pocketOffsetMm : undefined,
    customGrid: bin?.kind === "binShell" ? bin.customGrid : false,
    customGridSize: bin?.kind === "binShell" ? bin.customGridSize : false,
    splitToBuildPlate:
      bin?.kind === "binShell" ? bin.splitToBuildPlate : false,
    buildPlateWidthMm:
      bin?.kind === "binShell" ? bin.buildPlateWidthMm : undefined,
    buildPlateDepthMm:
      bin?.kind === "binShell" ? bin.buildPlateDepthMm : undefined,
    ...patch,
  }).apply(doc);
}

export function setInsertSplitToBuildPlateCommand(enabled: boolean): Command {
  return {
    id: `insert-split-${Date.now()}`,
    type: "SetInsertSplitToBuildPlate",
    label: enabled ? "Split to build plate" : "Single piece",
    apply: (doc) => patchBinShell(doc, { splitToBuildPlate: enabled }),
    invert: (doc) => doc,
  };
}

export function setInsertBuildPlateSizeCommand(
  widthMm: number,
  depthMm: number,
): Command {
  return {
    id: `insert-bed-${Date.now()}`,
    type: "SetInsertBuildPlateSize",
    label: "Set build plate size",
    apply: (doc) =>
      patchBinShell(doc, {
        buildPlateWidthMm: clampBuildPlateMm(widthMm),
        buildPlateDepthMm: clampBuildPlateMm(depthMm),
        splitToBuildPlate: true,
      }),
    invert: (doc) => doc,
  };
}

export function setInsertGridSizeMmCommand(gridSizeMm: number): Command {
  const nextSize = clampGridSizeMm(gridSizeMm);
  return {
    id: "insert-grid-size-mm",
    type: "SetInsertGridSizeMm",
    label: `Grid size ${nextSize} mm`,
    apply: (doc) => {
      const withSize = {
        ...doc,
        gridfinity: {
          ...doc.gridfinity,
          gridSizeMm: nextSize,
        },
      };
      const flagged = patchBinShell(withSize, { customGridSize: true });
      const bin = flagged.features.find((f) => f.kind === "binShell");
      if (bin?.kind === "binShell" && bin.customGrid) {
        return applyInsertHeight(flagged);
      }
      return autosizeInsertBinCommand().apply(flagged);
    },
    invert: (doc) => doc,
  };
}

export function setInsertCustomGridSizeCommand(enabled: boolean): Command {
  return {
    id: `insert-custom-grid-size-${enabled ? "on" : "off"}`,
    type: "SetInsertCustomGridSize",
    label: enabled ? "Custom grid size on" : "Custom grid size off",
    apply: (doc) => {
      const withFlag = patchBinShell(doc, { customGridSize: enabled });
      if (enabled) {
        return withFlag;
      }
      const reset = {
        ...withFlag,
        gridfinity: {
          ...withFlag.gridfinity,
          gridSizeMm: DEFAULT_GRIDFINITY_PROFILE.gridSizeMm,
        },
      };
      const bin = reset.features.find((f) => f.kind === "binShell");
      if (bin?.kind === "binShell" && bin.customGrid) {
        return applyInsertHeight(reset);
      }
      return autosizeInsertBinCommand().apply(reset);
    },
    invert: (doc) => doc,
  };
}

export function replaceDocumentCommand(next: StudioDocument): Command {
  return {
    id: `replace-doc-${Date.now()}`,
    type: "ReplaceDocument",
    label: "Load document",
    apply: () => next,
    invert: (doc) => doc,
  };
}
