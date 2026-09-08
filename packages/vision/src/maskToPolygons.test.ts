import { describe, expect, it } from "vitest";
import { maskToPolygons } from "./maskToPolygons.js";

function nearest(
  pts: { x: number; y: number }[],
  target: { x: number; y: number },
) {
  return pts.reduce((best, p) =>
    Math.hypot(p.x - target.x, p.y - target.y) <
    Math.hypot(best.x - target.x, best.y - target.y)
      ? p
      : best,
  );
}

describe("maskToPolygons", () => {
  it("traces a filled rectangle", () => {
    const width = 40;
    const height = 30;
    const mask = new Uint8Array(width * height);
    for (let y = 8; y < 22; y += 1) {
      for (let x = 6; x < 30; x += 1) {
        mask[y * width + x] = 1;
      }
    }
    const polys = maskToPolygons(mask, width, height, { simplifyEpsilon: 0.8 });
    expect(polys.length).toBeGreaterThan(0);
    const pts = polys[0]!.points;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    expect(Math.min(...xs)).toBeLessThan(8);
    expect(Math.max(...xs)).toBeGreaterThan(28);
    expect(Math.min(...ys)).toBeLessThan(10);
    expect(Math.max(...ys)).toBeGreaterThan(20);
  });

  it("keeps the inner corner of an L instead of convex-hulling it", () => {
    const width = 28;
    const height = 28;
    const mask = new Uint8Array(width * height);
    for (let y = 4; y < 12; y += 1) {
      for (let x = 4; x < 22; x += 1) {
        mask[y * width + x] = 1;
      }
    }
    for (let y = 12; y < 22; y += 1) {
      for (let x = 4; x < 12; x += 1) {
        mask[y * width + x] = 1;
      }
    }
    const polys = maskToPolygons(mask, width, height, { simplifyEpsilon: 1.1 });
    expect(polys.length).toBe(1);
    const pts = polys[0]!.points;
    expect(pts.length).toBeGreaterThanOrEqual(6);
    const inner = nearest(pts, { x: 12, y: 12 });
    expect(Math.hypot(inner.x - 12, inner.y - 12)).toBeLessThan(2.5);
  });

  it("caps noisy contours to a usable number of points", () => {
    const width = 80;
    const height = 80;
    const mask = new Uint8Array(width * height);
    const cx = 40;
    const cy = 40;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const dx = x - cx;
        const dy = y - cy;
        const d = Math.hypot(dx, dy);
        const wave = 2 * Math.sin(Math.atan2(dy, dx) * 6);
        if (d <= 26 + wave) {
          mask[y * width + x] = 1;
        }
      }
    }
    const polys = maskToPolygons(mask, width, height, {
      simplifyEpsilon: 0.6,
      maxPoints: 24,
    });
    expect(polys.length).toBe(1);
    expect(polys[0]!.points.length).toBeLessThanOrEqual(24);
    expect(polys[0]!.points.length).toBeGreaterThanOrEqual(6);
  });

  it("keeps enough vertices on a curved outline", () => {
    const width = 90;
    const height = 70;
    const mask = new Uint8Array(width * height);
    const cx = 45;
    const cy = 35;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const nx = (x - cx) / 32;
        const ny = (y - cy) / 22;
        if (nx * nx + ny * ny <= 1) {
          mask[y * width + x] = 1;
        }
      }
    }
    const polys = maskToPolygons(mask, width, height, {
      simplifyEpsilon: 4,
      minPoints: 16,
      maxPoints: 40,
    });
    expect(polys.length).toBe(1);
    expect(polys[0]!.points.length).toBeGreaterThanOrEqual(16);
    expect(polys[0]!.points.length).toBeLessThanOrEqual(40);
  });
});
