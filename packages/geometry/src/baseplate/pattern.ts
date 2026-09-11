import type { GridfinityProfile } from "@gridfinity-studio/document";
import { cellCenterMm, magnetCentersInCell } from "@gridfinity-studio/gridfinity";

export type XY = { x: number; y: number };

/** Cell-center XY for a baseplate grid, including west/south spacers. */
export function baseplateCellOrigins(
  columns: number,
  rows: number,
  profile: GridfinityProfile,
  spacers: { westMm: number; southMm: number },
): XY[] {
  const origins: XY[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      const cell = cellCenterMm(col, row, profile);
      origins.push({
        x: cell.x + spacers.westMm,
        y: cell.y + spacers.southMm,
      });
    }
  }
  return origins;
}

/** Magnet/screw pad centers for every cell. */
export function baseplatePadOrigins(
  cells: XY[],
  profile: GridfinityProfile,
): XY[] {
  const offsets = magnetCentersInCell(profile);
  const origins: XY[] = [];
  for (const cell of cells) {
    for (const offset of offsets) {
      origins.push({ x: cell.x + offset.x, y: cell.y + offset.y });
    }
  }
  return origins;
}
