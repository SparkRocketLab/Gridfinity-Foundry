import {
  canRemoveOccupancyCell,
  canRestoreOccupancyCell,
  footprintMm,
  isCellOccupied,
  normalizeOccupancy,
} from "@gridfinity-studio/gridfinity";
import type { GridfinityProfile } from "@gridfinity-studio/document";
import { LucideIcon } from "../../studio/LucideIcon";

type BinCellEditorProps = {
  unitsX: number;
  unitsY: number;
  occupiedCells?: Array<{ col: number; row: number }>;
  profile: GridfinityProfile;
  onRemove: (col: number, row: number) => void;
  onRestore: (col: number, row: number) => void;
};

export function BinCellEditor({
  unitsX,
  unitsY,
  occupiedCells,
  profile,
  onRemove,
  onRestore,
}: BinCellEditorProps) {
  const outer = footprintMm(unitsX, unitsY, profile);
  const cells = normalizeOccupancy(unitsX, unitsY, occupiedCells);
  const pitchX = outer.widthMm / unitsX;
  const pitchY = outer.depthMm / unitsY;

  return (
    <div className="bin-cell-editor" role="group" aria-label="Bin cells">
      <svg
        viewBox={`0 0 ${outer.widthMm} ${outer.depthMm}`}
        className="bin-cell-editor-svg"
      >
        {Array.from({ length: unitsX * unitsY }, (_, index) => {
          const col = index % unitsX;
          const row = Math.floor(index / unitsX);
          const occupied = isCellOccupied(cells, col, row);
          const x = col * pitchX;
          const y = outer.depthMm - (row + 1) * pitchY;
          const btn = Math.min(pitchX, pitchY) * 0.36;
          const canRemove = canRemoveOccupancyCell(
            unitsX,
            unitsY,
            occupiedCells,
            col,
            row,
          );
          const canRestore = canRestoreOccupancyCell(
            unitsX,
            unitsY,
            occupiedCells,
            col,
            row,
          );
          return (
            <g key={`${col}-${row}`}>
              <rect
                x={x + 0.6}
                y={y + 0.6}
                width={Math.max(1, pitchX - 1.2)}
                height={Math.max(1, pitchY - 1.2)}
                className={
                  occupied ? "bin-cell-editor-cell" : "bin-cell-editor-cell is-empty"
                }
              />
              <foreignObject
                x={x + pitchX / 2 - btn / 2}
                y={y + pitchY / 2 - btn / 2}
                width={btn}
                height={btn}
              >
                {occupied ? (
                  <button
                    type="button"
                    className="bin-cell-editor-btn"
                    disabled={!canRemove}
                    aria-label={`Remove cell ${col + 1}, ${row + 1}`}
                    onClick={() => onRemove(col, row)}
                  >
                    <LucideIcon name="square-minus" />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="bin-cell-editor-btn"
                    disabled={!canRestore}
                    aria-label={`Restore cell ${col + 1}, ${row + 1}`}
                    onClick={() => onRestore(col, row)}
                  >
                    <LucideIcon name="square-plus" />
                  </button>
                )}
              </foreignObject>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
