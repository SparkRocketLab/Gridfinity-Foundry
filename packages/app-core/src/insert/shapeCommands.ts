import type {
  BuiltinShapeKind,
  Tool,
  Transform2D,
} from "@gridfinity-studio/document";
import {
  createEntityId,
  identityTransform2D,
} from "@gridfinity-studio/document";
import {
  FINGER_NOTCH_DIAMETER_MM,
  FINGER_NOTCH_LENGTH_DEFAULT_MM,
  INSERT_POCKET_DEPTH_DEFAULT_MM,
  POCKET_SHAPE_SIZE_DEFAULT_MM,
  RECTANGLE_DEPTH_DEFAULT_MM,
  RECTANGLE_WIDTH_DEFAULT_MM,
  TOP_TEXT_CONTENT_DEFAULT,
  TOP_TEXT_EXTRUDE_MM,
  TOP_TEXT_SIZE_DEFAULT_MM,
  clampFingerNotchDiameterMm,
  clampFingerNotchLengthMm,
  clampPocketShapeSizeMm,
  clampTopTextSizeMm,
  fingerNotchDepthMm,
  fingerNotchDiameterMm,
  fingerNotchLengthMm,
  fingerNotchPolygon,
  hasTopTextContent,
  isBuiltinPocketShape,
  isLayoutAccessory,
  isTopText,
  maxPocketDepthMm,
  pocketShapeLabel,
  pocketShapePolygon,
  pocketShapeSizeFromOutline,
  sanitizeTopTextContent,
  topTextBoundsPolygon,
  traceOffsetMm,
  type PocketShapeKind,
} from "@gridfinity-studio/gridfinity";
import { binShellFeature } from "../binCommands.js";
import type { Command } from "../command.js";
import {
  applyInsertHeight,
  binInnerBounds,
  layoutInsetMm,
  layoutOriginOffsetMm,
  nextShapeName,
  syncCavitiesCommand,
  withShapePlacement,
} from "./helpers.js";
import { upsertToolCommand } from "./toolCommands.js";

function fingerNotchToolDiameterMm(tool: Tool): number {
  return clampFingerNotchDiameterMm(
    fingerNotchDiameterMm(tool.outlines[0]?.points ?? []),
  );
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
      const bin = binShellFeature(doc) ?? undefined;
      const insetMm = layoutInsetMm(bin);
      const unitsX = bin?.unitsX ?? 1;
      const unitsY = bin?.unitsY ?? 1;
      const inner = binInnerBounds(doc, insetMm)(unitsX, unitsY);
      const origin = layoutOriginOffsetMm(bin);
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
          (pocketKind === "rectangle" ? RECTANGLE_WIDTH_DEFAULT_MM : sizeMm),
      );
      const heightMm = clampPocketShapeSizeMm(
        placement?.heightMm ??
          (pocketKind === "rectangle" ? RECTANGLE_DEPTH_DEFAULT_MM : sizeMm),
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
      const bin = binShellFeature(doc) ?? undefined;
      const insetMm = layoutInsetMm(bin);
      const unitsX = bin?.unitsX ?? 1;
      const unitsY = bin?.unitsY ?? 1;
      const inner = binInnerBounds(doc, insetMm)(unitsX, unitsY);
      const origin = layoutOriginOffsetMm(bin);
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
