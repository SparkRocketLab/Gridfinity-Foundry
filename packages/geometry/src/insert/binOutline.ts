import type { Vec2 } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  binOccupancyOutline,
  isCellOccupied,
  isFullRectangleOccupancy,
  normalizeOccupancy,
  offsetClosedRing,
  type GridCell,
} from "@gridfinity-studio/gridfinity";
import {
  rectRingWithCornerRadii,
  roundedRectRing,
} from "../baseplate/meshBuilder.js";
import type { InsertMeshParams } from "./buildInsertMesh.js";
import {
  ALL_LIP_SIDES,
  cornerRadiiForLipSides,
  hasAllLipSides,
  type LipSides,
} from "./lipSides.js";

export function binOccupiedCells(params: {
  unitsX: number;
  unitsY: number;
  occupiedCells?: GridCell[];
}): GridCell[] {
  return normalizeOccupancy(params.unitsX, params.unitsY, params.occupiedCells);
}

export function binIsFullRectangle(params: {
  unitsX: number;
  unitsY: number;
  occupiedCells?: GridCell[];
}): boolean {
  return isFullRectangleOccupancy(
    params.unitsX,
    params.unitsY,
    params.occupiedCells,
  );
}

export function binHasCell(
  params: { unitsX: number; unitsY: number; occupiedCells?: GridCell[] },
  col: number,
  row: number,
): boolean {
  return isCellOccupied(binOccupiedCells(params), col, row);
}

export function binOuterRing(
  params: InsertMeshParams,
  widthMm: number,
  depthMm: number,
  radius: number,
  lipSides: LipSides = ALL_LIP_SIDES,
): Vec2[] {
  if (!binIsFullRectangle(params)) {
    return binOccupancyOutline(
      params.unitsX,
      params.unitsY,
      params.occupiedCells,
      params.profile,
      radius,
      4,
    );
  }
  if (hasAllLipSides(lipSides)) {
    return roundedRectRing(
      widthMm / 2,
      depthMm / 2,
      widthMm,
      depthMm,
      radius,
      0,
      4,
    ).map((point) => ({ x: point.x, y: point.y }));
  }
  return rectRingWithCornerRadii(
    widthMm / 2,
    depthMm / 2,
    widthMm,
    depthMm,
    cornerRadiiForLipSides(lipSides, radius),
    0,
    4,
  ).map((point) => ({ x: point.x, y: point.y }));
}

export function binInsetRing(outer: Vec2[], insetMm: number): Vec2[] {
  return offsetClosedRing(outer, Math.max(0, insetMm));
}

export function binCavityRing(
  params: InsertMeshParams,
  widthMm: number,
  depthMm: number,
  radius: number,
  wallThicknessMm: number,
  lipSides?: LipSides,
): Vec2[] {
  const wall = Math.max(GRIDFINITY.wallThicknessMinMm, wallThicknessMm);
  if (binIsFullRectangle(params) && (!lipSides || hasAllLipSides(lipSides))) {
    return [];
  }
  const outer = binOuterRing(params, widthMm, depthMm, radius, lipSides);
  return binInsetRing(outer, wall);
}
