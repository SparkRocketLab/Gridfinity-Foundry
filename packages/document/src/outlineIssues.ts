import type { Polygon, Tool, Transform2D, Vec2 } from "./types.js";
import { applyTransform2D, polygonBounds } from "./transform2d.js";
import {
  offsetPolygon,
  polygonSelfIntersects,
  polygonsOverlap,
} from "./offsetPolygon.js";

export type ToolOutlineIssue =
  | { kind: "self-intersection"; toolId: string; name: string }
  | {
      kind: "overlap";
      aId: string;
      bId: string;
      aName: string;
      bName: string;
    }
  | { kind: "out-of-bin"; toolId: string; name: string }
  | { kind: "under-lip"; toolId: string; name: string };

export function worldOffsetRings(tool: Tool): Vec2[][] {
  const clearance = tool.clearanceMm ?? 0;
  return tool.outlines.map((outline) =>
    offsetPolygon(
      outline.points.map((p) => applyTransform2D(p, tool.transform)),
      clearance,
    ),
  );
}

function collectOutlineIssues(
  prepared: Array<{
    id: string;
    name: string;
    rings: Vec2[][];
    ignoreOverlap?: boolean;
  }>,
  selfIntersections: boolean,
): ToolOutlineIssue[] {
  const issues: ToolOutlineIssue[] = [];
  if (selfIntersections) {
    for (const tool of prepared) {
      if (tool.rings.some((ring) => polygonSelfIntersects(ring))) {
        issues.push({
          kind: "self-intersection",
          toolId: tool.id,
          name: tool.name,
        });
      }
      for (let i = 0; i < tool.rings.length; i += 1) {
        for (let j = i + 1; j < tool.rings.length; j += 1) {
          if (polygonsOverlap(tool.rings[i]!, tool.rings[j]!)) {
            issues.push({
              kind: "overlap",
              aId: tool.id,
              bId: tool.id,
              aName: tool.name,
              bName: tool.name,
            });
          }
        }
      }
    }
  }
  for (let i = 0; i < prepared.length; i += 1) {
    for (let j = i + 1; j < prepared.length; j += 1) {
      if (prepared[i]!.ignoreOverlap || prepared[j]!.ignoreOverlap) {
        continue;
      }
      const overlaps = prepared[i]!.rings.some((ra) =>
        prepared[j]!.rings.some((rb) => polygonsOverlap(ra, rb)),
      );
      if (overlaps) {
        issues.push({
          kind: "overlap",
          aId: prepared[i]!.id,
          bId: prepared[j]!.id,
          aName: prepared[i]!.name,
          bName: prepared[j]!.name,
        });
      }
    }
  }
  return issues;
}

/** Raw photo traces: crossing edges and overlapping tools, before offset. */
export function findTraceOutlineIssues(tools: Tool[]): ToolOutlineIssue[] {
  return collectOutlineIssues(
    tools.map((tool) => ({
      id: tool.id,
      name: tool.name,
      rings: tool.outlines.map((outline) => outline.points),
    })),
    true,
  );
}

/** Layout rings after offset. Offset self-overlaps are repaired; only tool collisions remain. */
export function findLayoutOutlineIssues(tools: Tool[]): ToolOutlineIssue[] {
  return collectOutlineIssues(
    tools.map((tool) => ({
      id: tool.id,
      name: tool.name,
      rings: worldOffsetRings(tool),
      ignoreOverlap: tool.builtinShape === "fingerNotch",
    })),
    false,
  );
}

/**
 * Tools whose offset outline sits outside the bin footprint or under the
 * stacking-lip inset. Finger notches are ignored (they may cross the rim).
 */
export function findLayoutBoundsIssues(
  tools: Tool[],
  outer: { widthMm: number; depthMm: number },
  usableInsetMm: number,
): ToolOutlineIssue[] {
  const eps = 1e-4;
  const inset = Math.max(0, usableInsetMm);
  const issues: ToolOutlineIssue[] = [];
  for (const tool of tools) {
    if (tool.builtinShape === "fingerNotch") {
      continue;
    }
    // Rim labels sit on the wall top under the lip taper by design.
    const skipUnderLip = tool.builtinShape === "topText";
    const box = toolOutlineBounds(
      tool.outlines,
      tool.transform,
      tool.clearanceMm ?? 0,
    );
    const outside =
      box.minX < -eps ||
      box.minY < -eps ||
      box.maxX > outer.widthMm + eps ||
      box.maxY > outer.depthMm + eps;
    if (outside) {
      issues.push({ kind: "out-of-bin", toolId: tool.id, name: tool.name });
      continue;
    }
    if (!skipUnderLip && inset > eps) {
      const underLip =
        box.minX < inset - eps ||
        box.minY < inset - eps ||
        box.maxX > outer.widthMm - inset + eps ||
        box.maxY > outer.depthMm - inset + eps;
      if (underLip) {
        issues.push({ kind: "under-lip", toolId: tool.id, name: tool.name });
      }
    }
  }
  return issues;
}

export function findToolOutlineIssues(tools: Tool[]): ToolOutlineIssue[] {
  return findLayoutOutlineIssues(tools);
}

export function toolOutlineBounds(
  outlines: Polygon[],
  transform: Transform2D,
  clearanceMm = 0,
): { minX: number; minY: number; maxX: number; maxY: number } {
  const pts: Vec2[] = [];
  for (const outline of outlines) {
    const world = outline.points.map((p) => applyTransform2D(p, transform));
    const ring = clearanceMm ? offsetPolygon(world, clearanceMm) : world;
    for (const p of ring) {
      pts.push(p);
    }
  }
  return polygonBounds(pts);
}
