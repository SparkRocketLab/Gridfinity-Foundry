import { describe, expect, it } from "vitest";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import { createEmptyDocument } from "@gridfinity-studio/document";
import { GRIDFINITY, PEANUT, buildBaseplateFeature } from "@gridfinity-studio/gridfinity";
import { buildBaseplateMesh, socketLevels, ultralightPocketRing } from "./buildBaseplateMesh.js";
import {
  BaseplateMeshKernel,
  evaluateDocument,
  evaluateDocumentMeshes,
  exportDocumentSolids,
} from "./kernel.js";

describe("socketLevels", () => {
  it("matches the Gridfinity plate profile bins seat into", () => {
    const levels = socketLevels();
    expect(levels).toHaveLength(4);

    expect(levels[0]!.z).toBe(0);
    expect(levels[0]!.insetMm).toBeCloseTo(2.85);
    expect(levels[1]!.z).toBeCloseTo(0.7);
    expect(levels[1]!.insetMm).toBeCloseTo(2.15);
    expect(levels[2]!.z).toBeCloseTo(2.5);
    expect(levels[2]!.insetMm).toBeCloseTo(2.15);
    expect(levels[levels.length - 1]!.z).toBeCloseTo(4.65);
    expect(levels[levels.length - 1]!.insetMm).toBe(0);
  });
});

describe("ultralightPocketRing", () => {
  it("keeps corners inset while opening mid-sides toward the cell edge", () => {
    const pitch = 42;
    const cornerInset = 2.15;
    const midInset = 0.4;
    const ring = ultralightPocketRing(21, 21, pitch, cornerInset, midInset, 0);
    expect(ring.length).toBeGreaterThan(24);

    const midNorth = ring.reduce((best, p) =>
      Math.abs(p.x - 21) < Math.abs(best.x - 21) && p.y > 21 ? p : best,
    );
    // Mid-north should reach near half - midInset from center.
    expect(midNorth.y).toBeGreaterThan(21 + (21 - cornerInset));
    expect(midNorth.y).toBeCloseTo(21 + (21 - midInset), 0);
  });

  it("mirrors the same chamfer profile on both ends of each side", () => {
    const pitch = 42;
    const cx = 21;
    const cy = 21;
    const ring = ultralightPocketRing(cx, cy, pitch, 2.15, 0.4, 0);
    const hc = pitch / 2 - 2.15;

    const north = ring
      .filter((p) => p.y > cy + hc - 0.01)
      .sort((a, b) => a.x - b.x);
    expect(north.length).toBeGreaterThan(4);

    for (let i = 0; i < north.length; i += 1) {
      const a = north[i]!;
      const b = north[north.length - 1 - i]!;
      expect(a.y).toBeCloseTo(b.y, 6);
      expect(a.x - cx).toBeCloseTo(-(b.x - cx), 6);
    }
  });
});

describe("buildBaseplateMesh", () => {
  it("builds a non-empty 1×1 mesh", () => {
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    expect(mesh.positions.length).toBeGreaterThan(0);
    expect(mesh.indices.length).toBeGreaterThan(0);
    expect(mesh.indices.length % 3).toBe(0);
  });

  it("points the outer wall normals outward", () => {
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const pos = mesh.positions;
    const nrm = mesh.normals;
    const idx = mesh.indices;
    let maxY = -Infinity;
    for (let i = 1; i < pos.length; i += 3) {
      maxY = Math.max(maxY, pos[i]!);
    }
    let outward = 0;
    let inward = 0;
    for (let i = 0; i < idx.length; i += 3) {
      const ia = idx[i]! * 3;
      const ib = idx[i + 1]! * 3;
      const ic = idx[i + 2]! * 3;
      const y0 = pos[ia + 1]!;
      const y1 = pos[ib + 1]!;
      const y2 = pos[ic + 1]!;
      if (
        Math.abs(y0 - maxY) > 0.05 ||
        Math.abs(y1 - maxY) > 0.05 ||
        Math.abs(y2 - maxY) > 0.05
      ) {
        continue;
      }
      const ny = (nrm[ia + 1]! + nrm[ib + 1]! + nrm[ic + 1]!) / 3;
      if (ny > 0.5) {
        outward += 1;
      } else if (ny < -0.5) {
        inward += 1;
      }
    }
    expect(outward).toBeGreaterThan(0);
    expect(inward).toBe(0);
  });

  it("builds a larger plate with more triangles", () => {
    const small = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const large = buildBaseplateMesh({
      columns: 3,
      rows: 2,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    expect(large.indices.length).toBeGreaterThan(small.indices.length);
  });

  it("is open-bottom (cell center is not covered at z=0)", () => {
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const pitch = DEFAULT_GRIDFINITY_PROFILE.gridSizeMm;
    const cx = pitch / 2;
    const cy = pitch / 2;
    const pos = mesh.positions;
    const idx = mesh.indices;

    const contains = (
      ax: number,
      ay: number,
      bx: number,
      by: number,
      cx2: number,
      cy2: number,
      px: number,
      py: number,
    ): boolean => {
      const area = (bx - ax) * (cy2 - ay) - (cx2 - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) {
        return false;
      }
      const s = ((ax - cx2) * (ay - py) - (ay - cy2) * (ax - px)) / -area;
      const t = ((bx - ax) * (ay - py) - (by - ay) * (ax - px)) / -area;
      return s > 0 && t > 0 && s + t < 1;
    };

    let coversCenter = false;
    for (let i = 0; i < idx.length; i += 3) {
      const ia = idx[i]! * 3;
      const ib = idx[i + 1]! * 3;
      const ic = idx[i + 2]! * 3;
      const z0 = pos[ia + 2]!;
      const z1 = pos[ib + 2]!;
      const z2 = pos[ic + 2]!;
      if (Math.abs(z0) > 0.05 || Math.abs(z1) > 0.05 || Math.abs(z2) > 0.05) {
        continue;
      }
      if (
        contains(
          pos[ia]!,
          pos[ia + 1]!,
          pos[ib]!,
          pos[ib + 1]!,
          pos[ic]!,
          pos[ic + 1]!,
          cx,
          cy,
        )
      ) {
        coversCenter = true;
        break;
      }
    }
    expect(coversCenter).toBe(false);
  });

  it("opens the socket wide enough for a Gridfinity magnet base", () => {
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const pos = mesh.positions;
    const idx = mesh.indices;
    const tris: Array<[number, number, number, number, number, number, number, number, number]> = [];
    for (let i = 0; i < idx.length; i += 3) {
      const ia = idx[i]! * 3;
      const ib = idx[i + 1]! * 3;
      const ic = idx[i + 2]! * 3;
      tris.push([
        pos[ia]!, pos[ia + 1]!, pos[ia + 2]!,
        pos[ib]!, pos[ib + 1]!, pos[ib + 2]!,
        pos[ic]!, pos[ic + 1]!, pos[ic + 2]!,
      ]);
    }
    const openingAt = (z: number): number => {
      let best = Infinity;
      for (const t of tris) {
        const e1x = t[3]! - t[0]!;
        const e1y = t[4]! - t[1]!;
        const e1z = t[5]! - t[2]!;
        const e2x = t[6]! - t[0]!;
        const e2y = t[7]! - t[1]!;
        const e2z = t[8]! - t[2]!;
        const nx = e1y * e2z - e1z * e2y;
        if (Math.abs(nx) < 1e-12) {
          continue;
        }
        const ny = e1z * e2x - e1x * e2z;
        const nz = e1x * e2y - e1y * e2x;
        const hit = (nx * (t[0]! - 21) + ny * (t[1]! - 21) + nz * (t[2]! - z)) / nx;
        if (hit <= 0.05) {
          continue;
        }
        const px = 21 + hit;
        const py = 21;
        const pz = z;
        const v2x = px - t[0]!;
        const v2y = py - t[1]!;
        const v2z = pz - t[2]!;
        const d00 = e1x * e1x + e1y * e1y + e1z * e1z;
        const d01 = e1x * e2x + e1y * e2y + e1z * e2z;
        const d11 = e2x * e2x + e2y * e2y + e2z * e2z;
        const d20 = v2x * e1x + v2y * e1y + v2z * e1z;
        const d21 = v2x * e2x + v2y * e2y + v2z * e2z;
        const den = d00 * d11 - d01 * d01;
        if (Math.abs(den) < 1e-18) {
          continue;
        }
        const v = (d11 * d20 - d01 * d21) / den;
        const w = (d00 * d21 - d01 * d20) / den;
        if (v >= -1e-4 && w >= -1e-4 && v + w <= 1 + 1e-4) {
          best = Math.min(best, hit);
        }
      }
      return 2 * best;
    };
    // Male vertical is ~37.2 mm; female throat must be larger (~37.7 mm).
    expect(openingAt(2.0)).toBeCloseTo(37.7, 1);
    expect(openingAt(4.65)).toBeGreaterThan(41.4);
  });

  it("rounds the outer perimeter (no sharp corner vertices at 0,0)", () => {
    const mesh = buildBaseplateMesh({
      columns: 2,
      rows: 2,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const pos = mesh.positions;
    let hasSharpCorner = false;
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i]!;
      const y = pos[i + 1]!;
      if (Math.hypot(x, y) < 0.05) {
        hasSharpCorner = true;
        break;
      }
    }
    expect(hasSharpCorner).toBe(false);
  });

  it("keeps rounded corners on top faces when spacers are present", () => {
    const mesh = buildBaseplateMesh({
      columns: 5,
      rows: 4,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      spacers: { westMm: 0, eastMm: 17.1, southMm: 0, northMm: 0 },
    });
    const topZ = GRIDFINITY.socketHeightMm;
    const contains = (
      ax: number,
      ay: number,
      bx: number,
      by: number,
      cx2: number,
      cy2: number,
      px: number,
      py: number,
    ): boolean => {
      const area = (bx - ax) * (cy2 - ay) - (cx2 - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) {
        return false;
      }
      const s = ((ax - cx2) * (ay - py) - (ay - cy2) * (ax - px)) / -area;
      const t = ((bx - ax) * (ay - py) - (by - ay) * (ax - px)) / -area;
      return s > 0 && t > 0 && s + t < 1;
    };

    const covers = (px: number, py: number): boolean => {
      const pos = mesh.positions;
      const idx = mesh.indices;
      for (let i = 0; i < idx.length; i += 3) {
        const ia = idx[i]! * 3;
        const ib = idx[i + 1]! * 3;
        const ic = idx[i + 2]! * 3;
        if (
          Math.abs(pos[ia + 2]! - topZ) > 0.05 ||
          Math.abs(pos[ib + 2]! - topZ) > 0.05 ||
          Math.abs(pos[ic + 2]! - topZ) > 0.05
        ) {
          continue;
        }
        if (
          contains(
            pos[ia]!,
            pos[ia + 1]!,
            pos[ib]!,
            pos[ib + 1]!,
            pos[ic]!,
            pos[ic + 1]!,
            px,
            py,
          )
        ) {
          return true;
        }
      }
      return false;
    };

    // Sharp AABB corners must be outside the radiused top face.
    expect(covers(0.05, 0.05)).toBe(false);
    expect(covers(5 * 42 + 17.1 - 0.05, 0.05)).toBe(false);
    expect(covers(0.05, 4 * 42 - 0.05)).toBe(false);
    expect(covers(5 * 42 + 17.1 - 0.05, 4 * 42 - 0.05)).toBe(false);
  });

  it("adds corner pads for magnets without filling the cell floor", () => {
    const pitch = DEFAULT_GRIDFINITY_PROFILE.gridSizeMm;
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: true,
      screws: false,
    });
    const cx = pitch / 2;
    const cy = pitch / 2;
    const padZ =
      DEFAULT_GRIDFINITY_PROFILE.magnetDepthMm + GRIDFINITY.magnetFloorMm;
    const topZ = GRIDFINITY.socketHeightMm + padZ;
    const floorZ = GRIDFINITY.magnetFloorMm;

    const contains = (
      ax: number,
      ay: number,
      bx: number,
      by: number,
      cx2: number,
      cy2: number,
      px: number,
      py: number,
    ): boolean => {
      const area = (bx - ax) * (cy2 - ay) - (cx2 - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) {
        return false;
      }
      const s = ((ax - cx2) * (ay - py) - (ay - cy2) * (ax - px)) / -area;
      const t = ((bx - ax) * (ay - py) - (by - ay) * (ax - px)) / -area;
      return s > 0 && t > 0 && s + t < 1;
    };

    const covers = (px: number, py: number, zTarget: number): boolean => {
      const pos = mesh.positions;
      const idx = mesh.indices;
      for (let i = 0; i < idx.length; i += 3) {
        const ia = idx[i]! * 3;
        const ib = idx[i + 1]! * 3;
        const ic = idx[i + 2]! * 3;
        if (
          Math.abs(pos[ia + 2]! - zTarget) > 0.05 ||
          Math.abs(pos[ib + 2]! - zTarget) > 0.05 ||
          Math.abs(pos[ic + 2]! - zTarget) > 0.05
        ) {
          continue;
        }
        if (
          contains(
            pos[ia]!,
            pos[ia + 1]!,
            pos[ib]!,
            pos[ib + 1]!,
            pos[ic]!,
            pos[ic + 1]!,
            px,
            py,
          )
        ) {
          return true;
        }
      }
      return false;
    };

    let maxZ = -Infinity;
    for (let i = 2; i < mesh.positions.length; i += 3) {
      maxZ = Math.max(maxZ, mesh.positions[i]!);
    }
    expect(maxZ).toBeCloseTo(topZ, 5);

    // Cell center stays open (no full floor).
    expect(covers(cx, cy, 0)).toBe(false);
    expect(covers(cx, cy, padZ)).toBe(false);
    // Magnet hole is open at the top, but the pocket has a floor.
    expect(covers(cx - 13, cy - 13, padZ)).toBe(false);
    expect(covers(cx - 13 + 0.8, cy - 13 + 0.5, floorZ)).toBe(true);
    expect(covers(cx - 13 + 0.8, cy - 13 + 0.5, 0)).toBe(true);
    // Pad material exists beside the hole.
    expect(covers(cx - 13 + 4.5, cy - 13, padZ)).toBe(true);
    // Pad corners are radiused (no sharp pad AABB corner on the top face).
    const padHalf = GRIDFINITY.cornerPadSizeMm / 2;
    expect(covers(cx - 13 - padHalf + 0.05, cy - 13 - padHalf + 0.05, padZ)).toBe(
      false,
    );
  });

  it("countersinks screw-only corner pads on the top face", () => {
    const pitch = DEFAULT_GRIDFINITY_PROFILE.gridSizeMm;
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      screws: true,
    });
    const cx = pitch / 2 - 13;
    const cy = pitch / 2 - 13;
    const padZ = Math.min(2.4, DEFAULT_GRIDFINITY_PROFILE.magnetDepthMm);
    const screwR = GRIDFINITY.screwDiameterMm / 2;
    const sinkR = GRIDFINITY.screwCountersinkDiameterMm / 2;

    const contains = (
      ax: number,
      ay: number,
      bx: number,
      by: number,
      cx2: number,
      cy2: number,
      px: number,
      py: number,
    ): boolean => {
      const area = (bx - ax) * (cy2 - ay) - (cx2 - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) {
        return false;
      }
      const s = ((ax - cx2) * (ay - py) - (ay - cy2) * (ax - px)) / -area;
      const t = ((bx - ax) * (ay - py) - (by - ay) * (ax - px)) / -area;
      return s > 0 && t > 0 && s + t < 1;
    };

    const covers = (px: number, py: number, zTarget: number): boolean => {
      const pos = mesh.positions;
      const idx = mesh.indices;
      for (let i = 0; i < idx.length; i += 3) {
        const ia = idx[i]! * 3;
        const ib = idx[i + 1]! * 3;
        const ic = idx[i + 2]! * 3;
        if (
          Math.abs(pos[ia + 2]! - zTarget) > 0.05 ||
          Math.abs(pos[ib + 2]! - zTarget) > 0.05 ||
          Math.abs(pos[ic + 2]! - zTarget) > 0.05
        ) {
          continue;
        }
        if (
          contains(
            pos[ia]!,
            pos[ia + 1]!,
            pos[ib]!,
            pos[ib + 1]!,
            pos[ic]!,
            pos[ic + 1]!,
            px,
            py,
          )
        ) {
          return true;
        }
      }
      return false;
    };

    // Top opening is countersunk (larger than the screw shaft).
    expect(covers(cx + screwR + 0.2, cy, padZ)).toBe(false);
    expect(covers(cx + sinkR - 0.2, cy, padZ)).toBe(false);
    expect(covers(cx + sinkR + 0.4, cy, padZ)).toBe(true);
  });

  it("expands the plate footprint with edge spacers", () => {
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      spacers: { westMm: 3, eastMm: 5, southMm: 2, northMm: 4 },
    });
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      maxX = Math.max(maxX, mesh.positions[i]!);
      maxY = Math.max(maxY, mesh.positions[i + 1]!);
    }
    expect(maxX).toBeCloseTo(42 + 3 + 5, 1);
    expect(maxY).toBeCloseTo(42 + 2 + 4, 1);
  });

  it("keeps sockets open on a large plate with width spacers", () => {
    const pitch = DEFAULT_GRIDFINITY_PROFILE.gridSizeMm;
    const westMm = 17.1;
    const eastMm = 17.1;
    const columns = 10;
    const rows = 9;
    const topZ = GRIDFINITY.socketHeightMm;
    const mesh = buildBaseplateMesh({
      columns,
      rows,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      spacers: { westMm, eastMm, southMm: 0, northMm: 0 },
    });

    const contains = (
      ax: number,
      ay: number,
      bx: number,
      by: number,
      cx2: number,
      cy2: number,
      px: number,
      py: number,
    ): boolean => {
      const area = (bx - ax) * (cy2 - ay) - (cx2 - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) {
        return false;
      }
      const s = ((ax - cx2) * (ay - py) - (ay - cy2) * (ax - px)) / -area;
      const t = ((bx - ax) * (ay - py) - (by - ay) * (ax - px)) / -area;
      return s > 0 && t > 0 && s + t < 1;
    };

    const covers = (px: number, py: number, zTarget: number): boolean => {
      const pos = mesh.positions;
      const idx = mesh.indices;
      for (let i = 0; i < idx.length; i += 3) {
        const ia = idx[i]! * 3;
        const ib = idx[i + 1]! * 3;
        const ic = idx[i + 2]! * 3;
        const z0 = pos[ia + 2]!;
        const z1 = pos[ib + 2]!;
        const z2 = pos[ic + 2]!;
        if (
          Math.abs(z0 - zTarget) > 0.05 ||
          Math.abs(z1 - zTarget) > 0.05 ||
          Math.abs(z2 - zTarget) > 0.05
        ) {
          continue;
        }
        if (
          contains(
            pos[ia]!,
            pos[ia + 1]!,
            pos[ib]!,
            pos[ib + 1]!,
            pos[ic]!,
            pos[ic + 1]!,
            px,
            py,
          )
        ) {
          return true;
        }
      }
      return false;
    };

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < columns; col += 1) {
        const cx = (col + 0.5) * pitch + westMm;
        const cy = (row + 0.5) * pitch;
        expect(covers(cx, cy, topZ)).toBe(false);
        expect(covers(cx, cy, 0)).toBe(false);
      }
    }
  });

  it("keeps sockets open on split segments with one-sided spacers", () => {
    const pitch = DEFAULT_GRIDFINITY_PROFILE.gridSizeMm;
    const topZ = GRIDFINITY.socketHeightMm;
    // East-edge segment: only east spacer — grid flush with west/south/north.
    const columns = 5;
    const rows = 4;
    const eastMm = 17.1;
    const mesh = buildBaseplateMesh({
      columns,
      rows,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      spacers: { westMm: 0, eastMm, southMm: 0, northMm: 0 },
    });

    const contains = (
      ax: number,
      ay: number,
      bx: number,
      by: number,
      cx2: number,
      cy2: number,
      px: number,
      py: number,
    ): boolean => {
      const area = (bx - ax) * (cy2 - ay) - (cx2 - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) {
        return false;
      }
      const s = ((ax - cx2) * (ay - py) - (ay - cy2) * (ax - px)) / -area;
      const t = ((bx - ax) * (ay - py) - (by - ay) * (ax - px)) / -area;
      return s > 0 && t > 0 && s + t < 1;
    };

    const covers = (px: number, py: number, zTarget: number): boolean => {
      const pos = mesh.positions;
      const idx = mesh.indices;
      for (let i = 0; i < idx.length; i += 3) {
        const ia = idx[i]! * 3;
        const ib = idx[i + 1]! * 3;
        const ic = idx[i + 2]! * 3;
        if (
          Math.abs(pos[ia + 2]! - zTarget) > 0.05 ||
          Math.abs(pos[ib + 2]! - zTarget) > 0.05 ||
          Math.abs(pos[ic + 2]! - zTarget) > 0.05
        ) {
          continue;
        }
        if (
          contains(
            pos[ia]!,
            pos[ia + 1]!,
            pos[ib]!,
            pos[ib + 1]!,
            pos[ic]!,
            pos[ic + 1]!,
            px,
            py,
          )
        ) {
          return true;
        }
      }
      return false;
    };

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < columns; col += 1) {
        const cx = (col + 0.5) * pitch;
        const cy = (row + 0.5) * pitch;
        expect(covers(cx, cy, topZ)).toBe(false);
        expect(covers(cx, cy, 0)).toBe(false);
      }
    }
  });
});

describe("evaluateDocumentMeshes", () => {
  it("evaluates a document baseplate feature", () => {
    const doc = createEmptyDocument();
    doc.features.push(
      buildBaseplateFeature({ unitsX: 2, unitsY: 2, magnets: false }),
    );
    const result = evaluateDocumentMeshes(doc);
    expect(result.meshPreview).toHaveLength(1);
    expect(result.meshPreview[0]!.positions.length).toBeGreaterThan(0);
  });

  it("skipBaseplates leaves an empty preview", () => {
    const doc = createEmptyDocument();
    doc.features.push(
      buildBaseplateFeature({ unitsX: 2, unitsY: 2, magnets: false }),
    );
    const result = evaluateDocumentMeshes(doc, {
      skipBaseplates: true,
      skipInserts: true,
    });
    expect(result.meshPreview).toHaveLength(0);
    expect(result.solids).toHaveLength(0);
  });

  it("evaluateDocument previews baseplates as triangle meshes", async () => {
    const doc = createEmptyDocument();
    doc.features.push(
      buildBaseplateFeature({ unitsX: 2, unitsY: 2, magnets: false }),
    );
    const result = await evaluateDocument(doc);
    const meshes = evaluateDocumentMeshes(doc);
    expect(result.meshPreview).toHaveLength(1);
    expect(result.solids).toHaveLength(0);
    expect(result.meshPreview[0]!.positions.length).toBe(
      meshes.meshPreview[0]!.positions.length,
    );
  });

  it("exportDocumentSolids without OpenCascade returns no STEP", async () => {
    const doc = createEmptyDocument();
    doc.features.push(
      buildBaseplateFeature({ unitsX: 2, unitsY: 2, magnets: true }),
    );
    const result = await exportDocumentSolids(doc);
    expect(result.solids).toHaveLength(0);
    expect(result.meshPreview).toHaveLength(0);
  });

  it("splits oversized plates across the build bed", () => {
    const doc = createEmptyDocument();
    doc.features.push(
      buildBaseplateFeature({
        unitsX: 10,
        unitsY: 8,
        splitToBuildPlate: true,
        buildPlateWidthMm: 220,
        buildPlateDepthMm: 220,
      }),
    );
    const result = evaluateDocumentMeshes(doc);
    expect(result.meshPreview).toHaveLength(4);
    expect(result.meshPreview.every((m) => m.role === "baseplate-segment")).toBe(
      true,
    );
  });

  it("records peanut connectors for export without putting them in the preview", () => {
    const doc = createEmptyDocument();
    doc.features.push(
      buildBaseplateFeature({
        unitsX: 3,
        unitsY: 2,
        interconnects: true,
      }),
    );
    const result = evaluateDocumentMeshes(doc);
    const segments = result.meshPreview.filter(
      (m) => m.role === "baseplate-segment",
    );
    const peanuts = result.meshPreview.filter((m) => m.role === "peanut");
    expect(segments).toHaveLength(1);
    expect(peanuts).toHaveLength(0);
    expect(result.peanutKeyPlan?.count).toBeGreaterThan(0);
    expect(
      result.diagnostics.some((d) => d.message.includes("peanut")),
    ).toBe(true);
  });

  it("adds extra peanut keys to the export plan", () => {
    const base = createEmptyDocument();
    base.features.push(
      buildBaseplateFeature({
        unitsX: 3,
        unitsY: 2,
        interconnects: true,
      }),
    );
    const extra = createEmptyDocument();
    extra.features.push(
      buildBaseplateFeature({
        unitsX: 3,
        unitsY: 2,
        interconnects: true,
        peanutExtraCount: 4,
      }),
    );
    const without = evaluateDocumentMeshes(base).peanutKeyPlan?.count ?? 0;
    const withExtra = evaluateDocumentMeshes(extra).peanutKeyPlan?.count ?? 0;
    expect(withExtra).toBe(without + 4);
  });

  it("adds peanut keys beside the plate for export", async () => {
    const doc = createEmptyDocument();
    doc.features.push(
      buildBaseplateFeature({
        unitsX: 3,
        unitsY: 2,
        interconnects: true,
      }),
    );
    const preview = evaluateDocumentMeshes(doc);
    const result = await new BaseplateMeshKernel().withExportParts(preview);
    const segments = result.meshPreview.filter(
      (m) => m.role === "baseplate-segment",
    );
    const peanuts = result.meshPreview.filter((m) => m.role === "peanut");
    expect(segments).toHaveLength(1);
    expect(peanuts.length).toBeGreaterThan(0);
    expect(preview.meshPreview.filter((m) => m.role === "peanut")).toHaveLength(
      0,
    );

    let plateMaxX = -Infinity;
    for (const mesh of segments) {
      for (let i = 0; i < mesh.positions.length; i += 3) {
        plateMaxX = Math.max(plateMaxX, mesh.positions[i]!);
      }
    }
    for (const mesh of peanuts) {
      let peanutMinX = Infinity;
      for (let i = 0; i < mesh.positions.length; i += 3) {
        peanutMinX = Math.min(peanutMinX, mesh.positions[i]!);
      }
      expect(peanutMinX).toBeGreaterThan(plateMaxX);
    }
  });

  it("breaks peanut export keys into rafts of 10", async () => {
    const doc = createEmptyDocument();
    doc.features.push(
      buildBaseplateFeature({
        unitsX: 3,
        unitsY: 2,
        interconnects: true,
      }),
    );
    const preview = evaluateDocumentMeshes(doc);
    const result = await new BaseplateMeshKernel().withExportParts({
      ...preview,
      peanutKeyPlan: {
        featureId: preview.peanutKeyPlan!.featureId,
        count: 23,
      },
    });
    const peanuts = result.meshPreview.filter((m) => m.role === "peanut");
    expect(peanuts).toHaveLength(3);
  });

  it("notches the outer rim when interconnects are enabled", () => {
    const plain = buildBaseplateMesh({
      columns: 3,
      rows: 2,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const withSlots = buildBaseplateMesh({
      columns: 3,
      rows: 2,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      interconnects: true,
    });
    expect(withSlots.indices.length).toBeGreaterThan(plain.indices.length);
  });

  it("does not glue rectangular pads into T-junction sockets", () => {
    const mesh = buildBaseplateMesh({
      columns: 3,
      rows: 2,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      interconnects: true,
    });
    const pitch = DEFAULT_GRIDFINITY_PROFILE.gridSizeMm;
    const inner = 2.15 + PEANUT.rimPadMm;
    let boxHits = 0;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i]!;
      const y = mesh.positions[i + 1]!;
      if (Math.abs(x - pitch) < 0.06 && Math.abs(y - inner) < 0.06) {
        boxHits += 1;
      }
    }
    expect(boxHits).toBe(0);
  });

  it("thickens the rim behind a 1×1 mid-edge slot", () => {
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      interconnects: true,
    });
    const pitch = DEFAULT_GRIDFINITY_PROFILE.gridSizeMm;
    const wall = GRIDFINITY.socketBigTaperMm;
    let maxSouthWallY = 0;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i]!;
      const y = mesh.positions[i + 1]!;
      const z = mesh.positions[i + 2]!;
      if (
        Math.abs(x - pitch / 2) < 3 &&
        y > wall - 0.4 &&
        y < wall + PEANUT.rimPadMm + 0.5 &&
        z > 0.6 &&
        z < 2.6
      ) {
        maxSouthWallY = Math.max(maxSouthWallY, y);
      }
    }
    expect(maxSouthWallY).toBeGreaterThan(wall + PEANUT.rimPadMm * 0.5);
  });

  it("builds an ultralight plate with thinned mid-span walls", () => {
    const plain = buildBaseplateMesh({
      columns: 2,
      rows: 2,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const ultra = buildBaseplateMesh({
      columns: 2,
      rows: 2,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      ultralight: true,
    });
    expect(ultra.indices.length).toBeGreaterThan(plain.indices.length);
    expect(ultra.positions.length).toBeGreaterThan(0);
  });

  it("keeps the ultralight top rim full width at mid-span", () => {
    const pitch = DEFAULT_GRIDFINITY_PROFILE.gridSizeMm;
    const topZ = GRIDFINITY.socketHeightMm;
    const topInset = GRIDFINITY.binClearanceMm / 2;
    const targetMid = GRIDFINITY.ultralightWallMm / 2;
    const midInset = Math.min(topInset, targetMid);
    expect(midInset).toBe(topInset);

    const ring = ultralightPocketRing(
      pitch / 2,
      pitch / 2,
      pitch,
      topInset,
      midInset,
      topZ,
    );
    const midNorth = ring.reduce((best, p) =>
      Math.abs(p.x - pitch / 2) < Math.abs(best.x - pitch / 2) && p.y > pitch / 2
        ? p
        : best,
    );
    const cornerNorth = ring.reduce((best, p) =>
      p.y > best.y ? p : best,
    );
    // Top mid matches the corner opening — full-width rim, no extra notch.
    expect(midNorth.y).toBeCloseTo(cornerNorth.y, 1);
    expect(midNorth.y).toBeCloseTo(pitch / 2 + (pitch / 2 - topInset), 1);
  });

  it("keeps sockets open on split segments that inherit edge spacers", () => {
    const doc = createEmptyDocument();
    doc.features.push(
      buildBaseplateFeature({
        unitsX: 10,
        unitsY: 8,
        splitToBuildPlate: true,
        buildPlateWidthMm: 220,
        buildPlateDepthMm: 220,
        spacerWestMm: 8,
        spacerEastMm: 8,
      }),
    );
    const result = evaluateDocumentMeshes(doc);
    expect(result.meshPreview.length).toBeGreaterThan(1);

    const topZ = GRIDFINITY.socketHeightMm;
    const contains = (
      ax: number,
      ay: number,
      bx: number,
      by: number,
      cx2: number,
      cy2: number,
      px: number,
      py: number,
    ): boolean => {
      const area = (bx - ax) * (cy2 - ay) - (cx2 - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) {
        return false;
      }
      const s = ((ax - cx2) * (ay - py) - (ay - cy2) * (ax - px)) / -area;
      const t = ((bx - ax) * (ay - py) - (by - ay) * (ax - px)) / -area;
      return s > 0 && t > 0 && s + t < 1;
    };

    for (const mesh of result.meshPreview) {
      // Label encodes segment-row-col-unitsX×unitsY; sample first cell of local mesh
      // after undoing assembly translation by using relative inset from AABB min.
      let minX = Infinity;
      let minY = Infinity;
      for (let i = 0; i < mesh.positions.length; i += 3) {
        minX = Math.min(minX, mesh.positions[i]!);
        minY = Math.min(minY, mesh.positions[i + 1]!);
      }
      // First socket center is ~half pitch in from the grid (not spacer) corner.
      // West-spacer segments start with spacer, so probe further in.
      const probeX = minX + 30;
      const probeY = minY + 30;
      let covered = false;
      const idx = mesh.indices;
      const pos = mesh.positions;
      for (let i = 0; i < idx.length; i += 3) {
        const ia = idx[i]! * 3;
        const ib = idx[i + 1]! * 3;
        const ic = idx[i + 2]! * 3;
        if (
          Math.abs(pos[ia + 2]! - topZ) > 0.05 ||
          Math.abs(pos[ib + 2]! - topZ) > 0.05 ||
          Math.abs(pos[ic + 2]! - topZ) > 0.05
        ) {
          continue;
        }
        if (
          contains(
            pos[ia]!,
            pos[ia + 1]!,
            pos[ib]!,
            pos[ib + 1]!,
            pos[ic]!,
            pos[ic + 1]!,
            probeX,
            probeY,
          )
        ) {
          covered = true;
          break;
        }
      }
      expect(covered).toBe(false);
    }
  });

  it("keeps one mesh when split to build plate is off", () => {
    const doc = createEmptyDocument();
    doc.features.push(
      buildBaseplateFeature({
        unitsX: 10,
        unitsY: 8,
        splitToBuildPlate: false,
        buildPlateWidthMm: 220,
        buildPlateDepthMm: 220,
      }),
    );
    const result = evaluateDocumentMeshes(doc);
    expect(result.meshPreview).toHaveLength(1);
  });
});
