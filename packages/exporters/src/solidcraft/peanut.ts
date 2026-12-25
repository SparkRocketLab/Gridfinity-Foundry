import {
  PEANUT,
  peanutMaleCenterSpacingMm,
  peanutMaleLobeRadiusMm,
  peanutMaleWaistWidthMm,
  peanutSlotLobeRadiusMm,
  peanutWaistFilletRadiusMm,
  peanutWaistWidthMm,
} from "@gridfinity-studio/gridfinity";
import type { Vec2 } from "./types.js";

function outlineLocal(
  lobeRadius: number,
  centerSpacing: number,
  waistWidth: number,
  segmentsPerLobe = 16,
): Vec2[] {
  const half = centerSpacing / 2;
  const h = waistWidth / 2;
  const fillet = peanutWaistFilletRadiusMm(lobeRadius, centerSpacing, waistWidth);
  const c1x = -half;
  const c2x = half;
  const fTopY = h + fillet;
  const dist = Math.hypot(0 - c1x, fTopY);
  const ux = (0 - c1x) / dist;
  const uy = fTopY / dist;
  const tTopLeft = { x: c1x + lobeRadius * ux, y: lobeRadius * uy };
  const tTopRight = { x: c2x - lobeRadius * ux, y: lobeRadius * uy };
  const points: Vec2[] = [];
  const pushArc = (
    cx: number,
    cy: number,
    radius: number,
    a0: number,
    a1: number,
    segments: number,
  ) => {
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const a = a0 + (a1 - a0) * t;
      points.push({ x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a) });
    }
  };
  const aTopLeft = Math.atan2(tTopLeft.y, tTopLeft.x - c1x);
  const aBotLeft = Math.atan2(-tTopLeft.y, tTopLeft.x - c1x);
  const aTopRight = Math.atan2(tTopRight.y, tTopRight.x - c2x);
  const aBotRight = Math.atan2(-tTopRight.y, tTopRight.x - c2x);
  pushArc(c1x, 0, lobeRadius, aBotLeft, aTopLeft - Math.PI * 2, segmentsPerLobe);
  pushArc(0, fTopY, fillet, Math.atan2(tTopLeft.y - fTopY, tTopLeft.x), Math.atan2(tTopRight.y - fTopY, tTopRight.x), 6);
  pushArc(c2x, 0, lobeRadius, aTopRight, aBotRight, segmentsPerLobe);
  pushArc(0, -fTopY, fillet, Math.atan2(-tTopRight.y + fTopY, tTopRight.x), Math.atan2(-tTopLeft.y + fTopY, tTopLeft.x), 6);
  return points;
}

export function peanutOutlineAt(
  cx: number,
  cy: number,
  angleRad: number,
  male: boolean,
): Vec2[] {
  const lobe = male ? peanutMaleLobeRadiusMm() : peanutSlotLobeRadiusMm();
  const spacing = male ? peanutMaleCenterSpacingMm() : PEANUT.centerSpacingMm;
  const waist = male
    ? peanutMaleWaistWidthMm()
    : peanutWaistWidthMm(lobe, spacing);
  const local = outlineLocal(lobe, spacing, waist);
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  return local.map((point) => ({
    x: cx + point.x * cos - point.y * sin,
    y: cy + point.x * sin + point.y * cos,
  }));
}

export function halfPeanutSlot(
  x: number,
  y: number,
  outwardAngleRad: number,
): Vec2[] {
  const outline = peanutOutlineAt(x, y, outwardAngleRad + Math.PI, false);
  const ox = Math.cos(outwardAngleRad);
  const oy = Math.sin(outwardAngleRad);
  const inner = outline.filter((point) => {
    const dx = point.x - x;
    const dy = point.y - y;
    return dx * ox + dy * oy <= 0.05;
  });
  const extend = 2;
  if (inner.length < 3) {
    return outline;
  }
  const start = inner[0]!;
  const end = inner[inner.length - 1]!;
  return [
    { x: start.x + ox * extend, y: start.y + oy * extend },
    ...inner,
    { x: end.x + ox * extend, y: end.y + oy * extend },
  ];
}
