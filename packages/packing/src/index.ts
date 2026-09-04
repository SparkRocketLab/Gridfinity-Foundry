import type {
  ArrangementPlacement,
  Tool,
  Transform2D,
} from "@gridfinity-studio/document";
import { identityTransform2D } from "@gridfinity-studio/document";

export type PackingBounds = {
  widthMm: number;
  depthMm: number;
};

export type PackingRequest = {
  tools: Tool[];
  bounds: PackingBounds;
  clearanceMm: number;
  /** Allowed rotation snaps in degrees (e.g. [0, 90, 180, 270]). */
  rotationSnapsDeg?: number[];
};

export type PackingResult = {
  placements: ArrangementPlacement[];
  fitted: boolean;
};

/**
 * Layout optimizer writes placement transforms back into the document.
 * Algorithms can be swapped without changing the document schema.
 */
export function optimizeLayout(request: PackingRequest): PackingResult {
  const placements: ArrangementPlacement[] = request.tools.map((tool, index) => {
    const transform: Transform2D = {
      ...identityTransform2D(),
      ...tool.transform,
      translation: {
        x: request.clearanceMm,
        y: request.clearanceMm + index * 10,
      },
    };
    return { toolId: tool.id, transform };
  });

  return {
    placements,
    fitted: false,
  };
}
