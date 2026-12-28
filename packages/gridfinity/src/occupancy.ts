import type { GridfinityProfile, Vec2 } from "@gridfinity-studio/document";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import { GRIDFINITY } from "./math.js";

export type GridCell = {
  col: number;
  row: number;
};

export type CellRectMm = {
  col: number;
  row: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
};

const NEIGHBORS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function cellKey(col: number, row: number): string {
  return `${col},${row}`;
}

export function fullOccupancy(unitsX: number, unitsY: number): GridCell[] {
  const cells: GridCell[] = [];
  const cols = Math.max(1, Math.round(unitsX));
  const rows = Math.max(1, Math.round(unitsY));
  for (let col = 0; col < cols; col += 1) {
    for (let row = 0; row < rows; row += 1) {
      cells.push({ col, row });
    }
  }
  return cells;
}

function sortCells(cells: GridCell[]): GridCell[] {
  return [...cells].sort((a, b) => a.col - b.col || a.row - b.row);
}

export function occupancySet(cells: readonly GridCell[]): Set<string> {
  return new Set(cells.map((cell) => cellKey(cell.col, cell.row)));
}

export function isCellOccupied(
  cells: readonly GridCell[],
  col: number,
  row: number,
): boolean {
  return cells.some((cell) => cell.col === col && cell.row === row);
}

export function isOccupancyConnected(cells: readonly GridCell[]): boolean {
  if (cells.length <= 1) {
    return cells.length === 1;
  }
  const set = occupancySet(cells);
  const start = cells[0]!;
  const seen = new Set<string>([cellKey(start.col, start.row)]);
  const queue = [start];
  while (queue.length > 0) {
    const current = queue.pop()!;
    for (const [dc, dr] of NEIGHBORS) {
      const col = current.col + dc;
      const row = current.row + dr;
      const key = cellKey(col, row);
      if (!set.has(key) || seen.has(key)) {
        continue;
      }
      seen.add(key);
      queue.push({ col, row });
    }
  }
  return seen.size === set.size;
}

export function isFullRectangleOccupancy(
  unitsX: number,
  unitsY: number,
  cells: readonly GridCell[] | undefined,
): boolean {
  const normalized = normalizeOccupancy(unitsX, unitsY, cells);
  return normalized.length === Math.max(1, unitsX) * Math.max(1, unitsY);
}

/**
 * Keep in-bounds unique cells. Missing or empty occupancy means a full rectangle.
 * Invalid disconnected sets fall back to the full rectangle so geometry stays printable.
 */
export function normalizeOccupancy(
  unitsX: number,
  unitsY: number,
  cells: readonly GridCell[] | undefined | null,
): GridCell[] {
  const cols = Math.max(1, Math.round(unitsX));
  const rows = Math.max(1, Math.round(unitsY));
  if (!cells || cells.length === 0) {
    return fullOccupancy(cols, rows);
  }
  const seen = new Set<string>();
  const next: GridCell[] = [];
  for (const cell of cells) {
    const col = Math.round(cell.col);
    const row = Math.round(cell.row);
    if (col < 0 || row < 0 || col >= cols || row >= rows) {
      continue;
    }
    const key = cellKey(col, row);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    next.push({ col, row });
  }
  if (next.length === 0 || !isOccupancyConnected(next)) {
    return fullOccupancy(cols, rows);
  }
  return sortCells(next);
}

export function occupancyForSegment(
  occupiedCells: readonly GridCell[] | undefined,
  originCol: number,
  originRow: number,
  unitsX: number,
  unitsY: number,
): { empty: boolean; occupiedCells?: GridCell[] } {
  if (!occupiedCells) {
    return { empty: false };
  }
  const local = occupiedCells
    .filter(
      (cell) =>
        cell.col >= originCol &&
        cell.row >= originRow &&
        cell.col < originCol + unitsX &&
        cell.row < originRow + unitsY,
    )
    .map((cell) => ({
      col: cell.col - originCol,
      row: cell.row - originRow,
    }));
  if (local.length === 0) {
    return { empty: true };
  }
  return {
    empty: false,
    occupiedCells: isFullRectangleOccupancy(unitsX, unitsY, local)
      ? undefined
      : normalizeOccupancy(unitsX, unitsY, local),
  };
}

export function occupancyAfterResize(
  previousUnitsX: number,
  previousUnitsY: number,
  nextUnitsX: number,
  nextUnitsY: number,
  cells: readonly GridCell[] | undefined,
): GridCell[] | undefined {
  const previous = normalizeOccupancy(previousUnitsX, previousUnitsY, cells);
  if (isFullRectangleOccupancy(previousUnitsX, previousUnitsY, previous)) {
    return undefined;
  }
  const kept = previous.filter(
    (cell) => cell.col < nextUnitsX && cell.row < nextUnitsY,
  );
  const grown = [...kept];
  for (let col = 0; col < nextUnitsX; col += 1) {
    for (let row = 0; row < nextUnitsY; row += 1) {
      const wasInside = col < previousUnitsX && row < previousUnitsY;
      if (!wasInside) {
        grown.push({ col, row });
      }
    }
  }
  const normalized = normalizeOccupancy(nextUnitsX, nextUnitsY, grown);
  return isFullRectangleOccupancy(nextUnitsX, nextUnitsY, normalized)
    ? undefined
    : normalized;
}

export function canRemoveOccupancyCell(
  unitsX: number,
  unitsY: number,
  cells: readonly GridCell[] | undefined,
  col: number,
  row: number,
): boolean {
  const current = normalizeOccupancy(unitsX, unitsY, cells);
  if (current.length <= 1) {
    return false;
  }
  if (!isCellOccupied(current, col, row)) {
    return false;
  }
  const next = current.filter((cell) => cell.col !== col || cell.row !== row);
  return isOccupancyConnected(next);
}

export function removeOccupancyCell(
  unitsX: number,
  unitsY: number,
  cells: readonly GridCell[] | undefined,
  col: number,
  row: number,
): GridCell[] | null {
  if (!canRemoveOccupancyCell(unitsX, unitsY, cells, col, row)) {
    return null;
  }
  return normalizeOccupancy(
    unitsX,
    unitsY,
    normalizeOccupancy(unitsX, unitsY, cells).filter(
      (cell) => cell.col !== col || cell.row !== row,
    ),
  );
}

export function canRestoreOccupancyCell(
  unitsX: number,
  unitsY: number,
  cells: readonly GridCell[] | undefined,
  col: number,
  row: number,
): boolean {
  if (col < 0 || row < 0 || col >= unitsX || row >= unitsY) {
    return false;
  }
  const current = normalizeOccupancy(unitsX, unitsY, cells);
  if (isCellOccupied(current, col, row)) {
    return false;
  }
  return NEIGHBORS.some(([dc, dr]) =>
    isCellOccupied(current, col + dc, row + dr),
  );
}

export function restoreOccupancyCell(
  unitsX: number,
  unitsY: number,
  cells: readonly GridCell[] | undefined,
  col: number,
  row: number,
): GridCell[] | undefined | null {
  if (!canRestoreOccupancyCell(unitsX, unitsY, cells, col, row)) {
    return null;
  }
  const next = normalizeOccupancy(unitsX, unitsY, [
    ...normalizeOccupancy(unitsX, unitsY, cells),
    { col, row },
  ]);
  return isFullRectangleOccupancy(unitsX, unitsY, next) ? undefined : next;
}

export function occupiedCellRects(
  unitsX: number,
  unitsY: number,
  cells: readonly GridCell[] | undefined,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
  clearanceMm: number = GRIDFINITY.binClearanceMm,
): CellRectMm[] {
  const occupied = normalizeOccupancy(unitsX, unitsY, cells);
  const maxCol = Math.max(...occupied.map((cell) => cell.col));
  const maxRow = Math.max(...occupied.map((cell) => cell.row));
  const pitch = profile.gridSizeMm;
  return occupied.map((cell) => {
    const x0 = cell.col * pitch;
    const y0 = cell.row * pitch;
    const x1 =
      cell.col === maxCol
        ? (cell.col + 1) * pitch - clearanceMm
        : (cell.col + 1) * pitch;
    const y1 =
      cell.row === maxRow
        ? (cell.row + 1) * pitch - clearanceMm
        : (cell.row + 1) * pitch;
    return { col: cell.col, row: cell.row, x0, y0, x1, y1 };
  });
}

function almostEqual(a: number, b: number, eps = 1e-6): boolean {
  return Math.abs(a - b) <= eps;
}

function pointKey(point: Vec2): string {
  return `${point.x.toFixed(5)},${point.y.toFixed(5)}`;
}

type DirectedEdge = { a: Vec2; b: Vec2 };

function boundaryEdges(rects: CellRectMm[]): DirectedEdge[] {
  const occupied = new Set(rects.map((rect) => cellKey(rect.col, rect.row)));
  const byCell = new Map(rects.map((rect) => [cellKey(rect.col, rect.row), rect]));
  const edges: DirectedEdge[] = [];
  for (const rect of rects) {
    if (!occupied.has(cellKey(rect.col, rect.row - 1))) {
      edges.push({ a: { x: rect.x0, y: rect.y0 }, b: { x: rect.x1, y: rect.y0 } });
    }
    if (!occupied.has(cellKey(rect.col + 1, rect.row))) {
      edges.push({ a: { x: rect.x1, y: rect.y0 }, b: { x: rect.x1, y: rect.y1 } });
    }
    if (!occupied.has(cellKey(rect.col, rect.row + 1))) {
      edges.push({ a: { x: rect.x1, y: rect.y1 }, b: { x: rect.x0, y: rect.y1 } });
    }
    if (!occupied.has(cellKey(rect.col - 1, rect.row))) {
      edges.push({ a: { x: rect.x0, y: rect.y1 }, b: { x: rect.x0, y: rect.y0 } });
    }
    void byCell;
  }
  return edges;
}

function traceBoundary(edges: DirectedEdge[]): Vec2[] {
  if (edges.length === 0) {
    return [];
  }
  const outgoing = new Map<string, DirectedEdge[]>();
  for (const edge of edges) {
    const key = pointKey(edge.a);
    const list = outgoing.get(key) ?? [];
    list.push(edge);
    outgoing.set(key, list);
  }
  const start = edges[0]!;
  const ring: Vec2[] = [{ x: start.a.x, y: start.a.y }];
  let current = start;
  const used = new Set<DirectedEdge>();
  used.add(current);
  for (let guard = 0; guard < edges.length + 2; guard += 1) {
    ring.push({ x: current.b.x, y: current.b.y });
    if (almostEqual(current.b.x, start.a.x) && almostEqual(current.b.y, start.a.y)) {
      ring.pop();
      break;
    }
    const candidates = (outgoing.get(pointKey(current.b)) ?? []).filter(
      (edge) => !used.has(edge),
    );
    const next = candidates[0];
    if (!next) {
      break;
    }
    used.add(next);
    current = next;
  }
  return ring;
}

function cross(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

function filletCorner(
  prev: Vec2,
  curr: Vec2,
  next: Vec2,
  radius: number,
  segments: number,
): Vec2[] {
  const inX = curr.x - prev.x;
  const inY = curr.y - prev.y;
  const outX = next.x - curr.x;
  const outY = next.y - curr.y;
  const inLen = Math.hypot(inX, inY);
  const outLen = Math.hypot(outX, outY);
  if (inLen < 1e-6 || outLen < 1e-6) {
    return [curr];
  }
  const ix = inX / inLen;
  const iy = inY / inLen;
  const ox = outX / outLen;
  const oy = outY / outLen;
  const turn = cross(ix, iy, ox, oy);
  if (Math.abs(turn) < 1e-6) {
    return [curr];
  }
  const r = Math.max(0, Math.min(radius, inLen / 2 - 0.05, outLen / 2 - 0.05));
  if (r < 0.05) {
    return [curr];
  }
  const start = { x: curr.x - ix * r, y: curr.y - iy * r };
  const end = { x: curr.x + ox * r, y: curr.y + oy * r };
  const convex = turn > 0;
  // Convex corners cut the tip. Concave corners use the same radius on the
  // outside of the solid so the inner corner matches a neighboring bin.
  const normal = convex ? { x: -iy, y: ix } : { x: iy, y: -ix };
  const center = { x: start.x + normal.x * r, y: start.y + normal.y * r };
  const a0 = Math.atan2(start.y - center.y, start.x - center.x);
  const a1 = Math.atan2(end.y - center.y, end.x - center.x);
  let delta = a1 - a0;
  if (convex) {
    while (delta <= 0) {
      delta += Math.PI * 2;
    }
    while (delta > Math.PI) {
      delta -= Math.PI * 2;
    }
  } else {
    while (delta > Math.PI) {
      delta -= Math.PI * 2;
    }
    while (delta < -Math.PI) {
      delta += Math.PI * 2;
    }
  }
  const points: Vec2[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = a0 + (delta * i) / segments;
    points.push({
      x: center.x + r * Math.cos(t),
      y: center.y + r * Math.sin(t),
    });
  }
  return points;
}

export function roundClosedRing(
  ring: readonly Vec2[],
  radius: number,
  segmentsPerCorner = 4,
): Vec2[] {
  if (ring.length < 3 || radius <= 0) {
    return ring.map((point) => ({ x: point.x, y: point.y }));
  }
  const rounded: Vec2[] = [];
  for (let i = 0; i < ring.length; i += 1) {
    const prev = ring[(i - 1 + ring.length) % ring.length]!;
    const curr = ring[i]!;
    const next = ring[(i + 1) % ring.length]!;
    rounded.push(...filletCorner(prev, curr, next, radius, segmentsPerCorner));
  }
  return rounded;
}

/** Outer polyomino ring in bin coordinates, including Gridfinity clearance and corner radii. */
export function binOccupancyOutline(
  unitsX: number,
  unitsY: number,
  cells: readonly GridCell[] | undefined,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
  radiusMm: number = GRIDFINITY.socketCornerRadiusMm,
  segmentsPerCorner = 4,
): Vec2[] {
  const rects = occupiedCellRects(unitsX, unitsY, cells, profile);
  const sharp = traceBoundary(boundaryEdges(rects));
  if (sharp.length < 3) {
    return [];
  }
  const cleared = insetEastNorthExteriorEdges(
    sharp,
    profile.gridSizeMm,
    GRIDFINITY.binClearanceMm,
  );
  return roundClosedRing(cleared, radiusMm, segmentsPerCorner);
}

function onGridLine(value: number, pitch: number): boolean {
  const steps = value / pitch;
  return Math.abs(steps - Math.round(steps)) < 1e-6;
}

/**
 * Rectangular bins take the 0.5 mm clearance on the east and north outer walls.
 * Polyomino notches need the same inset so a neighboring bin can sit beside them.
 */
function insetEastNorthExteriorEdges(
  ring: readonly Vec2[],
  pitch: number,
  clearanceMm: number,
): Vec2[] {
  if (ring.length < 3 || clearanceMm <= 0) {
    return ring.map((point) => ({ x: point.x, y: point.y }));
  }
  const edges = ring.map((start, index) => {
    const end = ring[(index + 1) % ring.length]!;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    let x = start.x;
    let y = start.y;
    if (Math.abs(dx) < 1e-6 && dy > 0 && onGridLine(start.x, pitch)) {
      x -= clearanceMm;
    }
    if (Math.abs(dy) < 1e-6 && dx < 0 && onGridLine(start.y, pitch)) {
      y -= clearanceMm;
    }
    return { x, y, dx, dy };
  });
  return edges.map((edge, index) => {
    const prev = edges[(index - 1 + edges.length) % edges.length]!;
    const prevHorizontal = Math.abs(prev.dy) < 1e-6;
    const currHorizontal = Math.abs(edge.dy) < 1e-6;
    if (prevHorizontal && !currHorizontal) {
      return { x: edge.x, y: prev.y };
    }
    if (!prevHorizontal && currHorizontal) {
      return { x: prev.x, y: edge.y };
    }
    return { x: edge.x, y: edge.y };
  });
}

export function offsetClosedRing(
  ring: readonly Vec2[],
  insetMm: number,
): Vec2[] {
  if (ring.length < 3 || Math.abs(insetMm) < 1e-9) {
    return ring.map((point) => ({ x: point.x, y: point.y }));
  }
  const n = ring.length;
  const offset: Vec2[] = [];
  for (let i = 0; i < n; i += 1) {
    const prev = ring[(i - 1 + n) % n]!;
    const curr = ring[i]!;
    const next = ring[(i + 1) % n]!;
    const inX = curr.x - prev.x;
    const inY = curr.y - prev.y;
    const outX = next.x - curr.x;
    const outY = next.y - curr.y;
    const inLen = Math.hypot(inX, inY) || 1;
    const outLen = Math.hypot(outX, outY) || 1;
    const n1 = { x: -inY / inLen, y: inX / inLen };
    const n2 = { x: -outY / outLen, y: outX / outLen };
    let bx = n1.x + n2.x;
    let by = n1.y + n2.y;
    const bLen = Math.hypot(bx, by);
    if (bLen < 1e-6) {
      bx = n1.x;
      by = n1.y;
    } else {
      bx /= bLen;
      by /= bLen;
    }
    const denom = bx * n1.x + by * n1.y;
    const miter = Math.abs(denom) < 1e-4 ? insetMm : insetMm / denom;
    offset.push({
      x: curr.x + bx * miter,
      y: curr.y + by * miter,
    });
  }
  return offset;
}

export function occupiedBoundsMm(
  unitsX: number,
  unitsY: number,
  cells: readonly GridCell[] | undefined,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
): { minX: number; minY: number; maxX: number; maxY: number; widthMm: number; depthMm: number } {
  const rects = occupiedCellRects(unitsX, unitsY, cells, profile);
  const minX = Math.min(...rects.map((rect) => rect.x0));
  const minY = Math.min(...rects.map((rect) => rect.y0));
  const maxX = Math.max(...rects.map((rect) => rect.x1));
  const maxY = Math.max(...rects.map((rect) => rect.y1));
  return {
    minX,
    minY,
    maxX,
    maxY,
    widthMm: maxX - minX,
    depthMm: maxY - minY,
  };
}
