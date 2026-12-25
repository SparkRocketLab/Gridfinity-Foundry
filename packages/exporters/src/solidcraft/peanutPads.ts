import {
  GRIDFINITY,
  PEANUT,
  peanutSlotLobeRadiusMm,
  type PeanutSlotSite,
} from "@gridfinity-studio/gridfinity";
import { sampledRoundedRect } from "./sketches.js";
import type { Vec2 } from "./types.js";
import { ultralightRing } from "./ultralight.js";

function peanutPadExtraInset(
  x: number,
  y: number,
  cx: number,
  cy: number,
  pitch: number,
  inset: number,
  sites: PeanutSlotSite[],
): { dx: number; dy: number } {
  const wall = GRIDFINITY.socketBigTaperMm;
  const scale = wall <= 0 ? 0 : Math.min(1, inset / wall);
  if (scale <= 0 || sites.length === 0) {
    return { dx: 0, dy: 0 };
  }
  const half = pitch / 2;
  const halfW = peanutSlotLobeRadiusMm() + PEANUT.lineWidthMm;
  const blend = Math.max(PEANUT.rimPadMm, 1);
  let dx = 0;
  let dy = 0;
  for (const site of sites) {
    const ox = Math.cos(site.outwardAngleRad);
    const oy = Math.sin(site.outwardAngleRad);
    const siteOut = (site.x - cx) * ox + (site.y - cy) * oy;
    if (Math.abs(siteOut - half) > 1) {
      continue;
    }
    const vOut = (x - cx) * ox + (y - cy) * oy;
    if (vOut < half - inset - 1.5) {
      continue;
    }
    const tx = -oy;
    const ty = ox;
    const along = Math.abs((x - site.x) * tx + (y - site.y) * ty);
    if (along >= halfW + blend) {
      continue;
    }
    const alongScale =
      along <= halfW
        ? 1
        : 0.5 * (1 + Math.cos((Math.PI * (along - halfW)) / blend));
    const extra = PEANUT.rimPadMm * scale * alongScale;
    dx -= extra * ox;
    dy -= extra * oy;
  }
  return { dx, dy };
}

export function applyPeanutPadsToRing(
  ring: Vec2[],
  cx: number,
  cy: number,
  pitch: number,
  inset: number,
  sites: PeanutSlotSite[],
): Vec2[] {
  if (sites.length === 0) {
    return ring;
  }
  return ring.map((point) => {
    const { dx, dy } = peanutPadExtraInset(
      point.x,
      point.y,
      cx,
      cy,
      pitch,
      inset,
      sites,
    );
    if (dx === 0 && dy === 0) {
      return point;
    }
    return { x: point.x + dx, y: point.y + dy };
  });
}

function densifyLongEdges(ring: Vec2[], sideSamples: number): Vec2[] {
  if (sideSamples <= 0 || ring.length < 3) {
    return ring;
  }
  const out: Vec2[] = [];
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    out.push(a);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 2) {
      continue;
    }
    for (let s = 1; s <= sideSamples; s += 1) {
      const t = s / (sideSamples + 1);
      out.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      });
    }
  }
  return out;
}

export function socketPocketRing(
  cx: number,
  cy: number,
  pitch: number,
  inset: number,
  ultralight: boolean,
  padSites: PeanutSlotSite[] = [],
): Vec2[] {
  const raw = ultralight
    ? ultralightRing(
        cx,
        cy,
        pitch,
        inset,
        Math.min(inset, GRIDFINITY.ultralightWallMm / 2),
      )
    : densifyLongEdges(
        sampledRoundedRect({
          cx,
          cy,
          width: Math.max(pitch - 2 * inset, pitch * 0.15),
          depth: Math.max(pitch - 2 * inset, pitch * 0.15),
          radius: Math.max(GRIDFINITY.socketCornerRadiusMm - inset, 0.1),
          segmentsPerCorner: 5,
        }),
        padSites.length > 0 ? 12 : 0,
      );
  return applyPeanutPadsToRing(raw, cx, cy, pitch, inset, padSites);
}
