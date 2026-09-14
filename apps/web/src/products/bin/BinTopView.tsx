import type { BinFrontSide, GridfinityProfile } from "@gridfinity-studio/document";
import {
  GRIDFINITY,
  cellCenterMm,
  footprintMm,
  magnetCentersInCell,
} from "@gridfinity-studio/gridfinity";

export type BinTopViewProps = {
  unitsX: number;
  unitsY: number;
  profile: GridfinityProfile;
  wallThicknessMm: number;
  interiorWallThicknessMm?: number;
  compartmentsX?: number;
  compartmentsY?: number;
  magnets: boolean;
  screws: boolean;
  labelSlot: boolean;
  frontSide: BinFrontSide;
};

function frontArrow(
  frontSide: BinFrontSide,
  widthMm: number,
  depthMm: number,
): { x1: number; y1: number; x2: number; y2: number; labelX: number; labelY: number } {
  const midX = widthMm / 2;
  const midY = depthMm / 2;
  switch (frontSide) {
    case "north":
      return {
        x1: midX,
        y1: depthMm * 0.55,
        x2: midX,
        y2: depthMm - 2,
        labelX: midX,
        labelY: depthMm - 5,
      };
    case "east":
      return {
        x1: widthMm * 0.55,
        y1: midY,
        x2: widthMm - 2,
        y2: midY,
        labelX: widthMm - 8,
        labelY: midY - 3,
      };
    case "west":
      return {
        x1: widthMm * 0.45,
        y1: midY,
        x2: 2,
        y2: midY,
        labelX: 8,
        labelY: midY - 3,
      };
    case "south":
    default:
      return {
        x1: midX,
        y1: depthMm * 0.45,
        x2: midX,
        y2: 2,
        labelX: midX,
        labelY: 6,
      };
  }
}

/** Top-down plan of a Gridfinity bin: footprint, walls, holes, front. */
export function BinTopView({
  unitsX,
  unitsY,
  profile,
  wallThicknessMm,
  interiorWallThicknessMm = 0.8,
  compartmentsX = 1,
  compartmentsY = 1,
  magnets,
  screws,
  labelSlot,
  frontSide,
}: BinTopViewProps) {
  const outer = footprintMm(unitsX, unitsY, profile);
  const wall = Math.max(GRIDFINITY.wallThicknessMinMm, wallThicknessMm);
  const innerWall = Math.max(GRIDFINITY.wallThicknessMinMm, interiorWallThicknessMm);
  const compsX = Math.max(1, Math.round(compartmentsX));
  const compsY = Math.max(1, Math.round(compartmentsY));
  const innerW = Math.max(
    GRIDFINITY.interiorClearanceMinMm,
    outer.widthMm - 2 * wall,
  );
  const innerD = Math.max(
    GRIDFINITY.interiorClearanceMinMm,
    outer.depthMm - 2 * wall,
  );
  const outerR = Math.min(
    GRIDFINITY.socketCornerRadiusMm,
    outer.widthMm / 4,
    outer.depthMm / 4,
  );
  const innerR = Math.max(0.4, Math.min(outerR - wall, innerW / 4, innerD / 4));
  const cellW = (innerW - (compsX - 1) * innerWall) / compsX;
  const cellD = (innerD - (compsY - 1) * innerWall) / compsY;
  const pad = 8;
  const vbW = outer.widthMm + pad * 2;
  const vbH = outer.depthMm + pad * 2;
  const holeR = magnets
    ? profile.magnetDiameterMm / 2
    : GRIDFINITY.screwDiameterMm / 2;
  const arrow = frontArrow(frontSide, outer.widthMm, outer.depthMm);

  const holes: Array<{ cx: number; cy: number }> = [];
  if (magnets || screws) {
    for (let col = 0; col < unitsX; col += 1) {
      for (let row = 0; row < unitsY; row += 1) {
        const c = cellCenterMm(col, row, profile);
        const cx = c.x - GRIDFINITY.binClearanceMm / 2;
        const cy = c.y - GRIDFINITY.binClearanceMm / 2;
        for (const m of magnetCentersInCell(profile)) {
          holes.push({ cx: cx + m.x, cy: cy + m.y });
        }
      }
    }
  }

  return (
    <div className="bin-top-view">
      <svg
        viewBox={`${-pad} ${-pad} ${vbW} ${vbH}`}
        role="img"
        aria-label={`${unitsX} by ${unitsY} Gridfinity bin top view`}
      >
        <rect
          x={0}
          y={0}
          width={outer.widthMm}
          height={outer.depthMm}
          rx={outerR}
          ry={outerR}
          className="bin-top-outer"
        />
        {Array.from({ length: compsX }, (_, col) =>
          Array.from({ length: compsY }, (_, row) => {
            const x = wall + col * (cellW + innerWall);
            const y = wall + row * (cellD + innerWall);
            return (
              <rect
                key={`cell-${col}-${row}`}
                x={x}
                y={y}
                width={cellW}
                height={cellD}
                rx={Math.min(innerR, cellW / 4, cellD / 4)}
                ry={Math.min(innerR, cellW / 4, cellD / 4)}
                className="bin-top-inner"
              />
            );
          }),
        )}
        {Array.from({ length: unitsX + 1 }, (_, i) => (
          <line
            key={`vx-${i}`}
            x1={i * profile.gridSizeMm - GRIDFINITY.binClearanceMm / 2}
            y1={0}
            x2={i * profile.gridSizeMm - GRIDFINITY.binClearanceMm / 2}
            y2={outer.depthMm}
            className="bin-top-grid"
          />
        ))}
        {Array.from({ length: unitsY + 1 }, (_, i) => (
          <line
            key={`hy-${i}`}
            x1={0}
            y1={i * profile.gridSizeMm - GRIDFINITY.binClearanceMm / 2}
            x2={outer.widthMm}
            y2={i * profile.gridSizeMm - GRIDFINITY.binClearanceMm / 2}
            className="bin-top-grid"
          />
        ))}
        {holes.map((hole, index) => (
          <circle
            key={`hole-${index}`}
            cx={hole.cx}
            cy={hole.cy}
            r={holeR}
            className={magnets ? "bin-top-magnet" : "bin-top-screw"}
          />
        ))}
        {labelSlot ? (
          <rect
            x={
              frontSide === "east"
                ? outer.widthMm - GRIDFINITY.labelSlotDepthMm
                : frontSide === "west"
                  ? 0
                  : GRIDFINITY.labelSlotSideInsetMm
            }
            y={
              frontSide === "north"
                ? outer.depthMm - GRIDFINITY.labelSlotDepthMm
                : frontSide === "south"
                  ? 0
                  : GRIDFINITY.labelSlotSideInsetMm
            }
            width={
              frontSide === "east" || frontSide === "west"
                ? GRIDFINITY.labelSlotDepthMm
                : outer.widthMm - 2 * GRIDFINITY.labelSlotSideInsetMm
            }
            height={
              frontSide === "north" || frontSide === "south"
                ? GRIDFINITY.labelSlotDepthMm
                : outer.depthMm - 2 * GRIDFINITY.labelSlotSideInsetMm
            }
            className="bin-top-label"
          />
        ) : null}
        <line
          x1={arrow.x1}
          y1={arrow.y1}
          x2={arrow.x2}
          y2={arrow.y2}
          className="bin-top-front"
          markerEnd="url(#bin-front-arrow)"
        />
        <defs>
          <marker
            id="bin-front-arrow"
            markerWidth="6"
            markerHeight="6"
            refX="5"
            refY="3"
            orient="auto"
          >
            <path d="M0,0 L6,3 L0,6 Z" className="bin-top-front-head" />
          </marker>
        </defs>
        <text x={arrow.labelX} y={arrow.labelY} className="bin-top-front-label">
          Front
        </text>
      </svg>
      <p className="bin-top-caption">
        {unitsX} × {unitsY} · walls {wall.toFixed(1)} mm
        {compsX * compsY > 1
          ? ` · ${compsX}×${compsY} compartments`
          : ""}
        {magnets ? " · magnets" : ""}
        {screws ? " · screws" : ""}
        {labelSlot ? " · label" : ""}
      </p>
    </div>
  );
}
