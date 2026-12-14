import { addVerticalWallEdge, type MeshBuilder } from "../baseplate/meshBuilder.js";
import { lipSideForEdge, type LipSides } from "./lipSides.js";

/** Like `addVerticalWalls`, but only for edges on enabled lip sides. */
export function addVerticalWallsOnSides(
  mb: MeshBuilder,
  ring: Array<{ x: number; y: number }>,
  z0: number,
  z1: number,
  widthMm: number,
  depthMm: number,
  sides: LipSides,
  inward = false,
): void {
  const n = ring.length;
  for (let i = 0; i < n; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-9) {
      continue;
    }
    const side = lipSideForEdge(a.x, a.y, b.x, b.y, widthMm, depthMm);
    if (!sides[side]) {
      continue;
    }
    addVerticalWallEdge(mb, a, b, z0, z1, inward);
  }
}
