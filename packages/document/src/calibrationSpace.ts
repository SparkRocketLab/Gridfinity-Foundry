import type {
  Calibration,
  Polygon,
  StudioDocument,
  Tool,
  Vec2,
} from "./types.js";

function invertHomography3x3(h: number[]): number[] {
  const [a, b, c, d, e, f, g, i, j] = [
    h[0]!,
    h[1]!,
    h[2]!,
    h[3]!,
    h[4]!,
    h[5]!,
    h[6]!,
    h[7]!,
    h[8]!,
  ];
  const A = e * j - f * i;
  const B = c * i - b * j;
  const C = b * f - c * e;
  const D = f * g - d * j;
  const E = a * j - c * g;
  const F = c * d - a * f;
  const G = d * i - e * g;
  const H = b * g - a * i;
  const I = a * e - b * d;
  const det = a * A + b * D + c * G;
  if (Math.abs(det) < 1e-12) {
    throw new Error("Homography is not invertible");
  }
  return [A, B, C, D, E, F, G, H, I].map((v) => v / det);
}

function applyHomography3x3(h: number[], pt: Vec2): Vec2 {
  const w = h[6]! * pt.x + h[7]! * pt.y + h[8]!;
  if (Math.abs(w) < 1e-12) {
    return { x: 0, y: 0 };
  }
  return {
    x: (h[0]! * pt.x + h[1]! * pt.y + h[2]!) / w,
    y: (h[3]! * pt.x + h[4]! * pt.y + h[5]!) / w,
  };
}

function mapPolygonPoints(
  polygons: Polygon[],
  map: (point: Vec2) => Vec2,
): Polygon[] {
  return polygons.map((poly) => ({
    ...poly,
    points: poly.points.map(map),
    holes: poly.holes?.map((ring) => ring.map(map)),
  }));
}

export function imagePointToWorldMm(
  pt: Vec2,
  calibration?: Calibration,
): Vec2 {
  const h = calibration?.homography;
  if (!h || h.length < 9) {
    return { x: pt.x, y: pt.y };
  }
  return applyHomography3x3(h, pt);
}

export function worldPointToImage(
  pt: Vec2,
  calibration?: Calibration,
): Vec2 {
  const h = calibration?.homography;
  if (!h || h.length < 9) {
    return { x: pt.x, y: pt.y };
  }
  try {
    return applyHomography3x3(invertHomography3x3(h), pt);
  } catch {
    return { x: pt.x, y: pt.y };
  }
}

export function calibrationForTool(
  tool: Pick<Tool, "sourceAssetId">,
  calibrations: Calibration[],
): Calibration | undefined {
  if (!tool.sourceAssetId) {
    return undefined;
  }
  return calibrations.find((c) => c.assetId === tool.sourceAssetId);
}

export function toolOutlinesInWorld(
  tool: Tool,
  calibration?: Calibration,
): Polygon[] {
  if (tool.outlineSpace !== "image") {
    return tool.outlines;
  }
  return mapPolygonPoints(tool.outlines, (p) =>
    imagePointToWorldMm(p, calibration),
  );
}

export function toolInWorldSpace(
  tool: Tool,
  calibrations: Calibration[],
): Tool {
  if (tool.outlineSpace !== "image") {
    return tool;
  }
  return {
    ...tool,
    outlines: toolOutlinesInWorld(
      tool,
      calibrationForTool(tool, calibrations),
    ),
    outlineSpace: "world",
  };
}

export function photoToolToImageSpace(
  tool: Tool,
  calibration?: Calibration,
): Tool {
  if (tool.outlineSpace === "image" || !tool.sourceAssetId) {
    return tool;
  }
  if (!calibration?.homography || calibration.homography.length < 9) {
    return tool;
  }
  return {
    ...tool,
    outlineSpace: "image",
    outlines: mapPolygonPoints(tool.outlines, (p) =>
      worldPointToImage(p, calibration),
    ),
  };
}

export function migratePhotoToolsToImageSpace(
  doc: StudioDocument,
): StudioDocument {
  let changed = false;
  const tools = doc.tools.map((tool) => {
    const next = photoToolToImageSpace(
      tool,
      calibrationForTool(tool, doc.calibrations),
    );
    if (next !== tool) {
      changed = true;
    }
    return next;
  });
  return changed ? { ...doc, tools } : doc;
}
