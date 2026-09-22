import type {
  Calibration,
  Tool,
  Vec2,
} from "@gridfinity-studio/document";
import { applyTransform2D, invertTransform2D } from "@gridfinity-studio/document";
import { applyHomography, invertHomography } from "@gridfinity-studio/vision";

export type TraceVertex = {
  toolId: string;
  outlineIndex: number;
  pointIndex: number;
};

export function worldFromImage(pt: Vec2, calibration?: Calibration): Vec2 {
  if (calibration?.homography && calibration.homography.length >= 9) {
    return applyHomography(calibration.homography, pt);
  }
  return pt;
}

function worldToImage(pt: Vec2, calibration?: Calibration): Vec2 {
  if (!calibration?.homography || calibration.homography.length < 9) {
    return pt;
  }
  try {
    return applyHomography(invertHomography(calibration.homography), pt);
  } catch {
    return pt;
  }
}

export function photoEditPoint(
  tool: Tool,
  imagePt: Vec2,
  calibration?: Calibration,
): Vec2 {
  if (tool.outlineSpace === "image") {
    return imagePt;
  }
  return invertTransform2D(worldFromImage(imagePt, calibration), tool.transform);
}

export function toolOutlinePointToImage(
  point: Vec2,
  tool: Tool,
  calibration?: Calibration,
): Vec2 {
  if (tool.outlineSpace === "image") {
    return point;
  }
  return worldToImage(applyTransform2D(point, tool.transform), calibration);
}

export function sameTraceVertex(a: TraceVertex, b: TraceVertex): boolean {
  return (
    a.toolId === b.toolId &&
    a.outlineIndex === b.outlineIndex &&
    a.pointIndex === b.pointIndex
  );
}

export function selectTraceVertex(
  current: readonly TraceVertex[],
  next: TraceVertex,
): TraceVertex[] {
  const existing = current.find((v) => sameTraceVertex(v, next));
  if (existing) {
    return current.filter((v) => !sameTraceVertex(v, next));
  }
  if (current.length === 0 || current[0]!.toolId !== next.toolId) {
    return [next];
  }
  if (current.length === 1) {
    return [current[0]!, next];
  }
  return [current[0]!, next];
}

/** Pair selection is only for the explicit known-length workflow. */
export function nextSelectedVertices(
  current: readonly TraceVertex[],
  next: TraceVertex,
  measuring: boolean,
): TraceVertex[] {
  if (!measuring) {
    return [next];
  }
  return selectTraceVertex(current, next);
}

export function toolVertexImagePoint(
  tool: Tool,
  vertex: TraceVertex,
  calibration?: Calibration,
): Vec2 | null {
  const point = tool.outlines[vertex.outlineIndex]?.points[vertex.pointIndex];
  if (!point) {
    return null;
  }
  return toolOutlinePointToImage(point, tool, calibration);
}

export function imageSegmentLengthMm(
  a: Vec2,
  b: Vec2,
  calibration?: Calibration,
): number {
  const wa = worldFromImage(a, calibration);
  const wb = worldFromImage(b, calibration);
  return Math.hypot(wb.x - wa.x, wb.y - wa.y);
}

export function traceVerticesLengthMm(
  tool: Tool,
  a: TraceVertex,
  b: TraceVertex,
  calibration?: Calibration,
): number | null {
  const ia = toolVertexImagePoint(tool, a, calibration);
  const ib = toolVertexImagePoint(tool, b, calibration);
  if (!ia || !ib) {
    return null;
  }
  return imageSegmentLengthMm(ia, ib, calibration);
}
