import { describe, expect, it } from "vitest";
import {
  GRIDFINITY,
  PEANUT,
  peanutHalfLengthMm,
  peanutMaleCenterSpacingMm,
  peanutMaleLobeRadiusMm,
  peanutMaleWaistWidthMm,
  peanutSlotLobeRadiusMm,
  peanutSlotsForSegment,
  peanutStripSizeMm,
  peanutWaistWidthMm,
} from "@gridfinity-studio/gridfinity";
import {
  buildPeanutMesh,
  buildPeanutStripMesh,
  halfPeanutNotch,
  peanutOutline,
} from "./peanut.js";
import type { BuiltMesh } from "./meshBuilder.js";

function nonManifoldEdgeCount(mesh: BuiltMesh): number {
  const { positions, indices } = mesh;
  const quant = (value: number) => Math.round(value * 1e4);
  const vertexKey = (index: number) =>
    `${quant(positions[index * 3]!)},${quant(positions[index * 3 + 1]!)},${quant(positions[index * 3 + 2]!)}`;
  const edgeKey = (a: number, b: number) => {
    const ka = vertexKey(a);
    const kb = vertexKey(b);
    return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
  };
  const faces = new Map<string, number>();
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]!;
    const b = indices[i + 1]!;
    const c = indices[i + 2]!;
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const key = edgeKey(u, v);
      faces.set(key, (faces.get(key) ?? 0) + 1);
    }
  }
  let bad = 0;
  for (const count of faces.values()) {
    if (count !== 2) {
      bad += 1;
    }
  }
  return bad;
}

describe("peanutOutline", () => {
  it("prints the male peanut at 98% of the V3 footprint", () => {
    const ring = peanutOutline(
      0,
      0,
      0,
      peanutMaleLobeRadiusMm(),
      peanutMaleCenterSpacingMm(),
      24,
      peanutMaleWaistWidthMm(),
    );
    expect(ring.length).toBeGreaterThan(16);
    let area = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < ring.length; i += 1) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      area += a.x * b.y - b.x * a.y;
      minX = Math.min(minX, a.x);
      maxX = Math.max(maxX, a.x);
      minY = Math.min(minY, a.y);
      maxY = Math.max(maxY, a.y);
    }
    expect(Math.abs(area / 2)).toBeGreaterThan(9);
    // V3 STL 5.954 × 2.954 mm, printed at 98%.
    expect(maxX - minX).toBeCloseTo(5.96 * PEANUT.maleScale, 1);
    expect(maxY - minY).toBeCloseTo(2.96 * PEANUT.maleScale, 1);
    expect(peanutMaleWaistWidthMm()).toBeCloseTo(2 * PEANUT.maleScale, 5);
  });
});

describe("halfPeanutNotch", () => {
  it("puts endpoints on the plate edge and the tip inward", () => {
    for (const site of peanutSlotsForSegment(3, 2)) {
      const notch = halfPeanutNotch(site);
      const ox = Math.cos(site.outwardAngleRad);
      const oy = Math.sin(site.outwardAngleRad);
      const start = notch[0]!;
      const end = notch[notch.length - 1]!;
      const tip = notch[Math.floor(notch.length / 2)]!;

      const startOut = (start.x - site.x) * ox + (start.y - site.y) * oy;
      const endOut = (end.x - site.x) * ox + (end.y - site.y) * oy;
      const tipIn = -((tip.x - site.x) * ox + (tip.y - site.y) * oy);

      expect(startOut).toBeCloseTo(0, 5);
      expect(endOut).toBeCloseTo(0, 5);
      expect(tipIn).toBeGreaterThan(PEANUT.lobeRadiusMm);
      expect(tipIn).toBeCloseTo(
        PEANUT.centerSpacingMm / 2 + peanutSlotLobeRadiusMm(),
        1,
      );
    }
  });

  it("captures each lobe behind a throat narrower than the male", () => {
    const maleLobe = 2 * peanutMaleLobeRadiusMm();
    const throat = peanutWaistWidthMm(peanutSlotLobeRadiusMm());
    const notch = halfPeanutNotch(peanutSlotsForSegment(3, 2)[0]!);
    const chord = Math.hypot(
      notch[notch.length - 1]!.x - notch[0]!.x,
      notch[notch.length - 1]!.y - notch[0]!.y,
    );
    expect(chord).toBeCloseTo(throat, 5);
    expect(chord).toBeLessThan(maleLobe - PEANUT.lineWidthMm);
  });
});

describe("buildPeanutMesh", () => {
  it("extrudes a solid peanut", () => {
    const mesh = buildPeanutMesh();
    expect(mesh.positions.length).toBeGreaterThan(0);
    expect(mesh.indices.length % 3).toBe(0);
    let maxZ = -Infinity;
    for (let i = 2; i < mesh.positions.length; i += 3) {
      maxZ = Math.max(maxZ, mesh.positions[i]!);
    }
    expect(maxZ).toBeCloseTo(PEANUT.heightMm, 5);
    expect(maxZ).toBeCloseTo(GRIDFINITY.socketHeightMm, 5);
    expect(nonManifoldEdgeCount(mesh)).toBe(0);
  });
});

describe("buildPeanutStripMesh", () => {
  it("prints peanuts on the bed with a north-side snap sprue", () => {
    const one = buildPeanutStripMesh(1);
    const three = buildPeanutStripMesh(3);
    let oneMaxX = -Infinity;
    let threeMaxX = -Infinity;
    let threeMaxY = -Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < one.positions.length; i += 3) {
      oneMaxX = Math.max(oneMaxX, one.positions[i]!);
    }
    for (let i = 0; i < three.positions.length; i += 3) {
      threeMaxX = Math.max(threeMaxX, three.positions[i]!);
      threeMaxY = Math.max(threeMaxY, three.positions[i + 1]!);
      maxZ = Math.max(maxZ, three.positions[i + 2]!);
    }
    const size = peanutStripSizeMm(3);
    expect(threeMaxX).toBeGreaterThan(oneMaxX);
    expect(threeMaxX).toBeCloseTo(size.widthMm, 5);
    expect(threeMaxY).toBeCloseTo(size.depthMm, 5);
    expect(maxZ).toBeCloseTo(PEANUT.heightMm, 5);
    expect(three.indices.length).toBeGreaterThan(one.indices.length);
  });

  it("keeps a 10-key raft well under a typical printer bed", () => {
    const ten = buildPeanutStripMesh(10);
    let maxX = -Infinity;
    for (let i = 0; i < ten.positions.length; i += 3) {
      maxX = Math.max(maxX, ten.positions[i]!);
    }
    expect(maxX).toBeLessThan(120);
    expect(maxX).toBeCloseTo(peanutStripSizeMm(10).widthMm, 5);
    expect(nonManifoldEdgeCount(ten)).toBe(0);
  });
});

describe("peanutSlotsForSegment", () => {
  it("places mid-edge slots on a 1×1", () => {
    const slots = peanutSlotsForSegment(1, 1);
    expect(slots).toHaveLength(4);
    expect(new Set(slots.map((s) => s.edge)).size).toBe(4);
  });

  it("places grid-aligned slots on larger plates", () => {
    const slots = peanutSlotsForSegment(3, 2);
    expect(slots.length).toBeGreaterThanOrEqual(4);
    const south = slots.filter((s) => s.edge === "south");
    expect(south.some((s) => Math.abs(s.x - 42) < 1e-6)).toBe(true);
    expect(south.some((s) => Math.abs(s.x - 84) < 1e-6)).toBe(true);
    expect(peanutHalfLengthMm()).toBeGreaterThan(1);
  });

  it("omits peanut slots on edges that have spacers", () => {
    const slots = peanutSlotsForSegment(3, 2, undefined, {
      westMm: 5,
      eastMm: 5,
      southMm: 4,
      northMm: 4,
    });
    expect(slots).toHaveLength(0);
  });

  it("keeps peanuts only on non-spacer sides", () => {
    const slots = peanutSlotsForSegment(3, 2, undefined, {
      westMm: 5,
      eastMm: 5,
      southMm: 0,
      northMm: 0,
    });
    const edges = new Set(slots.map((s) => s.edge));
    expect(edges.has("west")).toBe(false);
    expect(edges.has("east")).toBe(false);
    expect(edges.has("south")).toBe(true);
    expect(edges.has("north")).toBe(true);
  });
});
