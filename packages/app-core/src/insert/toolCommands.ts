import type { Polygon, Tool, Transform2D } from "@gridfinity-studio/document";
import { createEntityId } from "@gridfinity-studio/document";
import type { Command } from "../command.js";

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
