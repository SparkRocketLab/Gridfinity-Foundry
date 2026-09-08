import type {
  ArrangementPlacement,
  Tool,
  Transform2D,
} from "@gridfinity-studio/document";
import {
  identityTransform2D,
  toolOutlineBounds,
} from "@gridfinity-studio/document";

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

type Aabb = { minX: number; minY: number; maxX: number; maxY: number };

function aabbFor(
  tool: Tool,
  transform: Transform2D,
  extraClearanceMm: number,
): Aabb {
  return toolOutlineBounds(
    tool.outlines,
    transform,
    (tool.clearanceMm ?? 0) + extraClearanceMm,
  );
}

function overlaps(a: Aabb, b: Aabb, gap: number): boolean {
  return (
    a.minX < b.maxX + gap &&
    a.maxX + gap > b.minX &&
    a.minY < b.maxY + gap &&
    a.maxY + gap > b.minY
  );
}

function inside(box: Aabb, bounds: PackingBounds, originX: number, originY: number): boolean {
  return (
    box.minX >= originX - 1e-6 &&
    box.minY >= originY - 1e-6 &&
    box.maxX <= originX + bounds.widthMm + 1e-6 &&
    box.maxY <= originY + bounds.depthMm + 1e-6
  );
}

function widthOf(box: Aabb): number {
  return box.maxX - box.minX;
}

function heightOf(box: Aabb): number {
  return box.maxY - box.minY;
}

/**
 * Bottom-left shelf packer with AABB collision and rotation snaps.
 * Layout optimizer writes placement transforms back into the document.
 */
export function optimizeLayout(request: PackingRequest): PackingResult {
  const snaps = request.rotationSnapsDeg ?? [0, 90, 180, 270];
  const gap = request.clearanceMm;
  const originX = 0;
  const originY = 0;
  const placed: Array<{ toolId: string; transform: Transform2D; box: Aabb }> = [];

  const sorted = [...request.tools].sort((a, b) => {
    const ba = toolOutlineBounds(a.outlines, a.transform, a.clearanceMm ?? 0);
    const bb = toolOutlineBounds(b.outlines, b.transform, b.clearanceMm ?? 0);
    return heightOf(bb) * widthOf(bb) - heightOf(ba) * widthOf(ba);
  });

  for (const tool of sorted) {
    let best: { transform: Transform2D; box: Aabb } | null = null;

    for (const rot of snaps) {
      const local: Transform2D = {
        ...identityTransform2D(),
        rotationDeg: rot,
        scale: tool.transform.scale,
        mirrored: tool.transform.mirrored,
      };
      const unplaced = aabbFor(tool, local, 0);
      const w = widthOf(unplaced);
      const h = heightOf(unplaced);
      const step = Math.max(2, Math.min(w, h, 8));
      for (let y = originY; y + h <= request.bounds.depthMm + 1e-6; y += step) {
        for (let x = originX; x + w <= request.bounds.widthMm + 1e-6; x += step) {
          const transform: Transform2D = {
            ...local,
            translation: {
              x: x - unplaced.minX,
              y: y - unplaced.minY,
            },
          };
          const box = aabbFor(tool, transform, 0);
          if (!inside(box, request.bounds, originX, originY)) {
            continue;
          }
          if (placed.some((p) => overlaps(box, p.box, gap))) {
            continue;
          }
          if (
            !best ||
            box.minY < best.box.minY - 1e-6 ||
            (Math.abs(box.minY - best.box.minY) < 1e-6 && box.minX < best.box.minX)
          ) {
            best = { transform, box };
          }
          if (best && best.box.minY <= originY + 1e-6 && best.box.minX <= originX + 1e-6) {
            break;
          }
        }
        if (best && best.box.minY <= originY + 1e-6 && best.box.minX <= originX + 1e-6) {
          break;
        }
      }
    }

    if (!best) {
      const fallback: Transform2D = {
        ...identityTransform2D(),
        ...tool.transform,
        translation: {
          x: originX + gap,
          y: originY + gap + placed.length * 10,
        },
      };
      placed.push({
        toolId: tool.id,
        transform: fallback,
        box: aabbFor(tool, fallback, 0),
      });
    } else {
      placed.push({ toolId: tool.id, transform: best.transform, box: best.box });
    }
  }

  const fitted = placed.every((p) => inside(p.box, request.bounds, originX, originY))
    && placed.every((p, i) =>
      placed.every((q, j) => i === j || !overlaps(p.box, q.box, gap - 1e-6)),
    );

  return {
    placements: placed.map((p) => ({ toolId: p.toolId, transform: p.transform })),
    fitted,
  };
}

export function smallestBinThatFits(
  widthMm: number,
  depthMm: number,
  gridSizeMm: number,
  maxUnits = 50,
): { unitsX: number; unitsY: number } {
  const unitsX = Math.min(maxUnits, Math.max(1, Math.ceil(widthMm / gridSizeMm)));
  const unitsY = Math.min(maxUnits, Math.max(1, Math.ceil(depthMm / gridSizeMm)));
  return { unitsX, unitsY };
}

export type PackedBin = {
  unitsX: number;
  unitsY: number;
  placements: ArrangementPlacement[];
  fitted: boolean;
};

/**
 * Search Gridfinity unit counts by area and pack tools into the smallest
 * bin whose inner bounds can hold them.
 */
export function smallestPackedBin(request: {
  tools: Tool[];
  clearanceMm: number;
  boundsFor: (unitsX: number, unitsY: number) => PackingBounds;
  maxUnits?: number;
}): PackedBin {
  const maxUnits = request.maxUnits ?? 12;
  if (request.tools.length === 0) {
    return { unitsX: 1, unitsY: 1, placements: [], fitted: true };
  }

  let fallback: PackedBin | null = null;
  for (let area = 1; area <= maxUnits * maxUnits; area += 1) {
    const pairs: Array<{ unitsX: number; unitsY: number }> = [];
    for (let unitsX = 1; unitsX <= maxUnits; unitsX += 1) {
      if (area % unitsX !== 0) {
        continue;
      }
      const unitsY = area / unitsX;
      if (unitsY < 1 || unitsY > maxUnits) {
        continue;
      }
      pairs.push({ unitsX, unitsY });
    }
    pairs.sort(
      (a, b) =>
        Math.abs(a.unitsX - a.unitsY) - Math.abs(b.unitsX - b.unitsY),
    );
    for (const pair of pairs) {
      const result = optimizeLayout({
        tools: request.tools,
        bounds: request.boundsFor(pair.unitsX, pair.unitsY),
        clearanceMm: request.clearanceMm,
      });
      const candidate: PackedBin = {
        unitsX: pair.unitsX,
        unitsY: pair.unitsY,
        placements: result.placements,
        fitted: result.fitted,
      };
      if (!fallback) {
        fallback = candidate;
      }
      if (result.fitted) {
        return candidate;
      }
    }
  }

  return (
    fallback ?? {
      unitsX: 1,
      unitsY: 1,
      placements: [],
      fitted: false,
    }
  );
}

function unionAabb(tools: Tool[]): Aabb | null {
  let box: Aabb | null = null;
  for (const tool of tools) {
    const next = aabbFor(tool, tool.transform, 0);
    if (!box) {
      box = { ...next };
      continue;
    }
    box = {
      minX: Math.min(box.minX, next.minX),
      minY: Math.min(box.minY, next.minY),
      maxX: Math.max(box.maxX, next.maxX),
      maxY: Math.max(box.maxY, next.maxY),
    };
  }
  return box;
}

export type LayoutBinSize = {
  unitsX: number;
  unitsY: number;
  shift: { x: number; y: number };
};

/**
 * Smallest Gridfinity grid that contains the current tool layout. Tools keep
 * their positions; they are only shifted if they sit past the origin.
 */
export function binUnitsForLayout(request: {
  tools: Tool[];
  boundsFor: (unitsX: number, unitsY: number) => PackingBounds;
  maxUnits?: number;
}): LayoutBinSize {
  const maxUnits = request.maxUnits ?? 12;
  const box = unionAabb(request.tools);
  if (!box) {
    return { unitsX: 1, unitsY: 1, shift: { x: 0, y: 0 } };
  }
  const shiftX = box.minX < 0 ? -box.minX : 0;
  const shiftY = box.minY < 0 ? -box.minY : 0;
  const maxX = box.maxX + shiftX;
  const maxY = box.maxY + shiftY;
  let best: { unitsX: number; unitsY: number } | null = null;
  for (let area = 1; area <= maxUnits * maxUnits; area += 1) {
    const pairs: Array<{ unitsX: number; unitsY: number }> = [];
    for (let unitsX = 1; unitsX <= maxUnits; unitsX += 1) {
      if (area % unitsX !== 0) {
        continue;
      }
      const unitsY = area / unitsX;
      if (unitsY < 1 || unitsY > maxUnits) {
        continue;
      }
      pairs.push({ unitsX, unitsY });
    }
    pairs.sort(
      (a, b) => Math.abs(a.unitsX - a.unitsY) - Math.abs(b.unitsX - b.unitsY),
    );
    for (const pair of pairs) {
      const inner = request.boundsFor(pair.unitsX, pair.unitsY);
      if (inner.widthMm + 1e-6 >= maxX && inner.depthMm + 1e-6 >= maxY) {
        best = pair;
        break;
      }
    }
    if (best) {
      break;
    }
  }
  return {
    unitsX: best?.unitsX ?? maxUnits,
    unitsY: best?.unitsY ?? maxUnits,
    shift: { x: shiftX, y: shiftY },
  };
}

/** Translation that centers the current tool group in `bounds`. */
export function centerShiftForLayout(
  tools: Tool[],
  bounds: PackingBounds,
): { x: number; y: number } {
  const box = unionAabb(tools);
  if (!box) {
    return { x: 0, y: 0 };
  }
  const width = box.maxX - box.minX;
  const depth = box.maxY - box.minY;
  const targetMinX = Math.max(0, (bounds.widthMm - width) / 2);
  const targetMinY = Math.max(0, (bounds.depthMm - depth) / 2);
  return {
    x: targetMinX - box.minX,
    y: targetMinY - box.minY,
  };
}
