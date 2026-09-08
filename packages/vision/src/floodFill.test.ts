import { describe, expect, it } from "vitest";
import { floodFillTrace } from "./floodFill.js";

function blank(width: number, height: number, gray: number) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const o = i * 4;
    data[o] = gray;
    data[o + 1] = gray;
    data[o + 2] = gray;
    data[o + 3] = 255;
  }
  return { width, height, data };
}

function fillRect(
  image: { width: number; data: Uint8ClampedArray },
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  gray: number,
) {
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = (y * image.width + x) * 4;
      image.data[i] = gray;
      image.data[i + 1] = gray;
      image.data[i + 2] = gray;
    }
  }
}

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

function fillRectRgb(
  image: { width: number; data: Uint8ClampedArray },
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  g: number,
  b: number,
) {
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = (y * image.width + x) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
    }
  }
}

describe("floodFillTrace", () => {
  it("extracts a contrasting square from a click", () => {
    const image = blank(32, 32, 240);
    fillRect(image, 8, 8, 24, 24, 20);
    const result = floodFillTrace(image, [{ x: 16, y: 16, label: 1 }]);
    expect(result.polygons.length).toBeGreaterThan(0);
    expect(result.polygons[0]!.points.length).toBeGreaterThanOrEqual(3);
  });

  it("traces an L-shaped tool instead of its convex hull", () => {
    const image = blank(48, 48, 236);
    fillRect(image, 8, 8, 36, 18, 28);
    fillRect(image, 8, 18, 18, 36, 28);
    const result = floodFillTrace(image, [{ x: 12, y: 12, label: 1 }]);
    expect(result.polygons.length).toBe(1);
    const pts = result.polygons[0]!.points;
    expect(pts.length).toBeGreaterThanOrEqual(6);
    const inner = nearest(pts, { x: 18, y: 18 });
    expect(Math.hypot(inner.x - 18, inner.y - 18)).toBeLessThan(3);
  });

  it("still finds a dark tool when the click lands on a bright highlight", () => {
    const image = blank(40, 40, 240);
    fillRect(image, 10, 10, 30, 30, 30);
    fillRect(image, 18, 18, 22, 22, 250);
    const result = floodFillTrace(image, [{ x: 20, y: 20, label: 1 }]);
    expect(result.polygons.length).toBe(1);
    const pts = result.polygons[0]!.points;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    expect(Math.min(...xs)).toBeLessThan(12);
    expect(Math.max(...xs)).toBeGreaterThan(28);
    expect(Math.min(...ys)).toBeLessThan(12);
    expect(Math.max(...ys)).toBeGreaterThan(28);
  });

  it("does not follow a gray shadow beside a colored tool", () => {
    const image = blank(80, 64, 236);
    fillRectRgb(image, 18, 8, 38, 56, 24, 48, 130);
    fillRectRgb(image, 38, 10, 58, 54, 168, 166, 158);
    const result = floodFillTrace(image, [{ x: 26, y: 32, label: 1 }]);
    expect(result.polygons.length).toBe(1);
    const xs = result.polygons[0]!.points.map((p) => p.x);
    expect(Math.max(...xs)).toBeLessThan(44);
    expect(Math.min(...xs)).toBeGreaterThan(14);
  });

  it("returns a coarse outline instead of a vertex for every contour pixel", () => {
    const image = blank(120, 160, 240);
    fillRect(image, 30, 16, 90, 144, 22);
    const result = floodFillTrace(image, [{ x: 60, y: 80, label: 1 }]);
    expect(result.polygons.length).toBe(1);
    const n = result.polygons[0]!.points.length;
    expect(n).toBeGreaterThanOrEqual(4);
    expect(n).toBeLessThanOrEqual(48);
  });

  it("keeps a detailed outline on a curved tool", () => {
    const image = blank(100, 80, 240);
    const cx = 50;
    const cy = 40;
    for (let y = 0; y < 80; y += 1) {
      for (let x = 0; x < 100; x += 1) {
        const nx = (x - cx) / 28;
        const ny = (y - cy) / 22;
        if (nx * nx + ny * ny <= 1) {
          const i = (y * 100 + x) * 4;
          image.data[i] = 22;
          image.data[i + 1] = 22;
          image.data[i + 2] = 22;
        }
      }
    }
    const result = floodFillTrace(image, [{ x: 50, y: 40, label: 1 }]);
    expect(result.polygons.length).toBe(1);
    const n = result.polygons[0]!.points.length;
    expect(n).toBeGreaterThanOrEqual(12);
    expect(n).toBeLessThanOrEqual(48);
  });
});
