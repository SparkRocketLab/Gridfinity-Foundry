import type { GridfinityProfile, Vec2 } from "@gridfinity-studio/document";
import {
  footprintMm,
  type BaseplateSegmentPlan,
} from "@gridfinity-studio/gridfinity";
import type { PocketRegion } from "./buildInsertMesh.js";
import type { TopTextLabelRegion } from "./buildInsertMesh.js";
import { intersectRings } from "./polygonBoolean.js";

function rectRing(widthMm: number, depthMm: number): Vec2[] {
  return [
    { x: 0, y: 0 },
    { x: widthMm, y: 0 },
    { x: widthMm, y: depthMm },
    { x: 0, y: depthMm },
  ];
}

function shiftRing(points: Vec2[], dx: number, dy: number): Vec2[] {
  return points.map((p) => ({ x: p.x - dx, y: p.y - dy }));
}

/**
 * Clip full-bin pockets into a segment's local frame.
 * World origin of the segment SW corner is `originCol/Row * gridSizeMm`.
 */
export function pocketsForInsertSegment(
  pockets: PocketRegion[],
  segment: BaseplateSegmentPlan,
  profile: GridfinityProfile,
): PocketRegion[] {
  const pitch = profile.gridSizeMm;
  const originX = segment.originCol * pitch;
  const originY = segment.originRow * pitch;
  const outer = footprintMm(segment.unitsX, segment.unitsY, profile);
  const clip = rectRing(outer.widthMm, outer.depthMm);
  const clipped: PocketRegion[] = [];

  for (const pocket of pockets) {
    const local = shiftRing(pocket.points, originX, originY);
    const parts = intersectRings(local, clip);
    for (const points of parts) {
      if (points.length < 3) {
        continue;
      }
      let slot = pocket.slot;
      if (slot) {
        const cx = slot.transform.translation.x - originX;
        const cy = slot.transform.translation.y - originY;
        if (
          cx < -1e-6 ||
          cy < -1e-6 ||
          cx > outer.widthMm + 1e-6 ||
          cy > outer.depthMm + 1e-6
        ) {
          // Notch center lives on another tile; keep the clipped outline only.
          slot = undefined;
        } else {
          slot = {
            ...slot,
            transform: {
              ...slot.transform,
              translation: { x: cx, y: cy },
            },
          };
        }
      }
      clipped.push({
        ...pocket,
        points,
        slot,
        role: slot ? pocket.role : pocket.role === "fingerNotch" ? "pocket" : pocket.role,
      });
    }
  }
  return clipped;
}

/** Shift rim labels into a segment's local frame; drop ones centered outside. */
export function topLabelsForInsertSegment(
  labels: TopTextLabelRegion[],
  segment: BaseplateSegmentPlan,
  profile: GridfinityProfile,
): TopTextLabelRegion[] {
  const pitch = profile.gridSizeMm;
  const originX = segment.originCol * pitch;
  const originY = segment.originRow * pitch;
  const outer = footprintMm(segment.unitsX, segment.unitsY, profile);
  const result: TopTextLabelRegion[] = [];
  for (const label of labels) {
    const cx = label.transform.translation.x - originX;
    const cy = label.transform.translation.y - originY;
    if (
      cx < -1e-6 ||
      cy < -1e-6 ||
      cx > outer.widthMm + 1e-6 ||
      cy > outer.depthMm + 1e-6
    ) {
      continue;
    }
    result.push({
      ...label,
      transform: {
        ...label.transform,
        translation: { x: cx, y: cy },
      },
    });
  }
  return result;
}
