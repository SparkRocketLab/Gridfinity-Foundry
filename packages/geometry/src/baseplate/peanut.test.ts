import { describe, expect, it } from "vitest";
import {
  GRIDFINITY,
  PEANUT,
  peanutHalfLengthMm,
  peanutSlotsForSegment,
} from "@gridfinity-studio/gridfinity";
import {
  buildPeanutMesh,
  halfPeanutNotch,
  peanutOutline,
} from "./peanut.js";

describe("peanutOutline", () => {
  it("builds a closed figure-8 with positive area", () => {
    const ring = peanutOutline(
      0,
      0,
      0,
      PEANUT.lobeRadiusMm,
      PEANUT.centerSpacingMm,
      12,
    );
    expect(ring.length).toBeGreaterThan(8);
    let area = 0;
    for (let i = 0; i < ring.length; i += 1) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      area += a.x * b.y - b.x * a.y;
    }
    expect(Math.abs(area / 2)).toBeGreaterThan(4);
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
      // Must stay inside the lite outer wall (~2.65 mm at the throat).
      expect(tipIn).toBeLessThan(2.4);
    }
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
