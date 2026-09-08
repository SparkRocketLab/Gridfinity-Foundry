import { describe, expect, it } from "vitest";
import { detectToolsOnPaper } from "./detectTools.js";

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
  r: number,
  g = r,
  b = r,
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

const letter = [
  { x: 10, y: 110 },
  { x: 90, y: 110 },
  { x: 90, y: 10 },
  { x: 10, y: 10 },
];

describe("detectToolsOnPaper", () => {
  it("finds a dark tool on a light page without a click", () => {
    const image = blank(100, 120, 40);
    fillRect(image, 10, 10, 90, 110, 236);
    fillRect(image, 38, 28, 62, 88, 24, 48, 120);
    const result = detectToolsOnPaper(image, letter);
    expect(result).toHaveLength(1);
    const xs = result[0]!.polygon.points.map((p) => p.x);
    const ys = result[0]!.polygon.points.map((p) => p.y);
    expect(Math.min(...xs)).toBeLessThan(42);
    expect(Math.max(...xs)).toBeGreaterThan(58);
    expect(Math.min(...ys)).toBeLessThan(32);
    expect(Math.max(...ys)).toBeGreaterThan(84);
  });

  it("finds two separate tools", () => {
    const image = blank(100, 120, 40);
    fillRect(image, 10, 10, 90, 110, 236);
    fillRect(image, 18, 24, 40, 70, 20);
    fillRect(image, 58, 40, 82, 92, 28, 40, 110);
    const result = detectToolsOnPaper(image, letter);
    expect(result.length).toBe(2);
  });

  it("returns nothing on an empty page", () => {
    const image = blank(100, 120, 40);
    fillRect(image, 10, 10, 90, 110, 236);
    expect(detectToolsOnPaper(image, letter)).toEqual([]);
  });

  it("does not treat a gray shadow as a second tool", () => {
    const image = blank(100, 120, 40);
    fillRect(image, 10, 10, 90, 110, 236);
    fillRect(image, 22, 24, 44, 92, 24, 48, 130);
    fillRect(image, 44, 28, 72, 90, 168, 166, 158);
    const result = detectToolsOnPaper(image, letter);
    expect(result).toHaveLength(1);
    const xs = result[0]!.polygon.points.map((p) => p.x);
    expect(Math.max(...xs)).toBeLessThan(50);
  });
});
