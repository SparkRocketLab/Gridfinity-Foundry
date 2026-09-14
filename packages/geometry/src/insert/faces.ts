import earcut from "earcut";
import { MeshBuilder, type Vec3 } from "../baseplate/meshBuilder.js";
import {
  lipSideForEdge,
  type LipSides,
} from "./lipSides.js";

export function addPolygonFace(
  mb: MeshBuilder,
  outerRing: Array<{ x: number; y: number }>,
  z: number,
  holes: Array<Array<{ x: number; y: number }>>,
  upward: boolean,
): void {
  if (outerRing.length < 3) {
    return;
  }

  const flat: number[] = [];
  for (const p of outerRing) {
    flat.push(p.x, p.y);
  }
  const holeIndices: number[] = [];

  for (const ring of holes) {
    holeIndices.push(flat.length / 2);
    for (let i = ring.length - 1; i >= 0; i -= 1) {
      const p = ring[i]!;
      flat.push(p.x, p.y);
    }
  }

  const indices = earcut(
    flat,
    holeIndices.length > 0 ? holeIndices : undefined,
    2,
  );
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i]!;
    const ib = indices[i + 1]!;
    const ic = indices[i + 2]!;
    const a: Vec3 = { x: flat[ia * 2]!, y: flat[ia * 2 + 1]!, z };
    const b: Vec3 = { x: flat[ib * 2]!, y: flat[ib * 2 + 1]!, z };
    const c: Vec3 = { x: flat[ic * 2]!, y: flat[ic * 2 + 1]!, z };
    if (upward) {
      mb.addTriangle(a, b, c);
    } else {
      mb.addTriangle(a, c, b);
    }
  }
}

export function addVerticalWalls(
  mb: MeshBuilder,
  ring: Array<{ x: number; y: number }>,
  z0: number,
  z1: number,
  inward = false,
): void {
  const n = ring.length;
  for (let i = 0; i < n; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    const lowerA: Vec3 = { x: a.x, y: a.y, z: z0 };
    const lowerB: Vec3 = { x: b.x, y: b.y, z: z0 };
    const upperB: Vec3 = { x: b.x, y: b.y, z: z1 };
    const upperA: Vec3 = { x: a.x, y: a.y, z: z1 };
    if (inward) {
      mb.addQuad(lowerA, upperA, upperB, lowerB);
    } else {
      mb.addQuad(lowerA, lowerB, upperB, upperA);
    }
  }
}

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
    const lowerA: Vec3 = { x: a.x, y: a.y, z: z0 };
    const lowerB: Vec3 = { x: b.x, y: b.y, z: z0 };
    const upperB: Vec3 = { x: b.x, y: b.y, z: z1 };
    const upperA: Vec3 = { x: a.x, y: a.y, z: z1 };
    if (inward) {
      mb.addQuad(lowerA, upperA, upperB, lowerB);
    } else {
      mb.addQuad(lowerA, lowerB, upperB, upperA);
    }
  }
}
