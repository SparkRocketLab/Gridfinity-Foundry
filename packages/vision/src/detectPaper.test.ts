import { describe, expect, it } from "vitest";
import type { Vec2 } from "@gridfinity-studio/document";
import type { RasterImage } from "./types.js";
import {
  clampPointToImage,
  detectPaperCorners,
  orderPaperCorners,
  orientPaperCorners,
} from "./detectPaper.js";
import { paperPreset } from "./paper.js";

function blank(width: number, height: number, gray = 40): RasterImage {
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
  image: RasterImage,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  gray: number,
) {
  const left = Math.max(0, Math.min(x0, x1));
  const right = Math.min(image.width - 1, Math.max(x0, x1));
  const top = Math.max(0, Math.min(y0, y1));
  const bottom = Math.min(image.height - 1, Math.max(y0, y1));
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const i = (y * image.width + x) * 4;
      image.data[i] = gray;
      image.data[i + 1] = gray;
      image.data[i + 2] = gray;
    }
  }
}

function fillConvex(
  image: RasterImage,
  pts: Vec2[],
  gray: number,
) {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.max(0, Math.floor(Math.min(...xs)));
  const maxX = Math.min(image.width - 1, Math.ceil(Math.max(...xs)));
  const minY = Math.max(0, Math.floor(Math.min(...ys)));
  const maxY = Math.min(image.height - 1, Math.ceil(Math.max(...ys)));
  const inside = (x: number, y: number) => {
    let sign = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      const cross = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
      if (Math.abs(cross) < 1e-6) {
        continue;
      }
      const s = Math.sign(cross);
      if (sign === 0) {
        sign = s;
      } else if (s !== sign) {
        return false;
      }
    }
    return true;
  };
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      if (!inside(x + 0.5, y + 0.5)) {
        continue;
      }
      const i = (y * image.width + x) * 4;
      image.data[i] = gray;
      image.data[i + 1] = gray;
      image.data[i + 2] = gray;
    }
  }
}

function expectOnImage(corners: Vec2[], image: RasterImage) {
  for (const p of corners) {
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.x).toBeLessThan(image.width);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.y).toBeLessThan(image.height);
  }
}

function nearest(corners: Vec2[], target: Vec2): Vec2 {
  return corners.reduce((best, p) =>
    Math.hypot(p.x - target.x, p.y - target.y) <
    Math.hypot(best.x - target.x, best.y - target.y)
      ? p
      : best,
  );
}

describe("clampPointToImage", () => {
  it("keeps paper corners on the photo", () => {
    expect(clampPointToImage({ x: -12, y: 40 }, 200, 100)).toEqual({ x: 0, y: 40 });
    expect(clampPointToImage({ x: 260, y: 140 }, 200, 100)).toEqual({
      x: 199,
      y: 99,
    });
  });
});

describe("orderPaperCorners", () => {
  it("orders image points bottom-left then clockwise", () => {
    const ordered = orderPaperCorners([
      { x: 180, y: 20 },
      { x: 20, y: 20 },
      { x: 30, y: 170 },
      { x: 170, y: 175 },
    ]);
    expect(ordered[0]!.x).toBeLessThan(60);
    expect(ordered[0]!.y).toBeGreaterThan(140);
    expect(ordered[1]!.x).toBeGreaterThan(140);
    expect(ordered[1]!.y).toBeGreaterThan(140);
    expect(ordered[2]!.x).toBeGreaterThan(140);
    expect(ordered[2]!.y).toBeLessThan(60);
    expect(ordered[3]!.x).toBeLessThan(60);
    expect(ordered[3]!.y).toBeLessThan(60);
  });
});

describe("orientPaperCorners", () => {
  it("rotates a landscape photo quad to match portrait paper", () => {
    const letter = paperPreset("letter");
    const landscape = [
      { x: 10, y: 160 },
      { x: 200, y: 160 },
      { x: 200, y: 10 },
      { x: 10, y: 10 },
    ];
    const oriented = orientPaperCorners(landscape, letter.widthMm, letter.heightMm);
    const width = Math.hypot(
      oriented[1]!.x - oriented[0]!.x,
      oriented[1]!.y - oriented[0]!.y,
    );
    const height = Math.hypot(
      oriented[3]!.x - oriented[0]!.x,
      oriented[3]!.y - oriented[0]!.y,
    );
    expect(width / height).toBeCloseTo(letter.widthMm / letter.heightMm, 1);
  });
});

describe("detectPaperCorners", () => {
  it("finds an axis-aligned white page on a dark desk", () => {
    const image = blank(220, 280, 36);
    fillRect(image, 28, 22, 188, 252, 245);
    const result = detectPaperCorners(image, {
      widthMm: 215.9,
      heightMm: 279.4,
    });
    expect(result).not.toBeNull();
    expect(result!.corners).toHaveLength(4);
    expectOnImage(result!.corners, image);
    const bl = nearest(result!.corners, { x: 28, y: 252 });
    const tr = nearest(result!.corners, { x: 188, y: 22 });
    expect(Math.hypot(bl.x - 28, bl.y - 252)).toBeLessThan(8);
    expect(Math.hypot(tr.x - 188, tr.y - 22)).toBeLessThan(8);
    expect(result!.corners[0]!.y).toBeGreaterThan(result!.corners[2]!.y);
  });

  it("ignores a dark tool sitting on the page", () => {
    const image = blank(200, 200, 30);
    fillRect(image, 20, 20, 180, 180, 250);
    fillRect(image, 70, 80, 120, 130, 18);
    const result = detectPaperCorners(image);
    expect(result).not.toBeNull();
    expectOnImage(result!.corners, image);
    for (const target of [
      { x: 20, y: 180 },
      { x: 180, y: 180 },
      { x: 180, y: 20 },
      { x: 20, y: 20 },
    ]) {
      const p = nearest(result!.corners, target);
      expect(Math.hypot(p.x - target.x, p.y - target.y)).toBeLessThan(8);
    }
  });

  it("finds a perspective page", () => {
    const image = blank(240, 200, 28);
    fillConvex(
      image,
      [
        { x: 36, y: 28 },
        { x: 210, y: 18 },
        { x: 226, y: 176 },
        { x: 24, y: 188 },
      ],
      242,
    );
    const result = detectPaperCorners(image);
    expect(result).not.toBeNull();
    expectOnImage(result!.corners, image);
    const bl = nearest(result!.corners, { x: 24, y: 188 });
    const br = nearest(result!.corners, { x: 226, y: 176 });
    const tr = nearest(result!.corners, { x: 210, y: 18 });
    const tl = nearest(result!.corners, { x: 36, y: 28 });
    expect(Math.hypot(bl.x - 24, bl.y - 188)).toBeLessThan(12);
    expect(Math.hypot(br.x - 226, br.y - 176)).toBeLessThan(12);
    expect(Math.hypot(tr.x - 210, tr.y - 18)).toBeLessThan(12);
    expect(Math.hypot(tl.x - 36, tl.y - 28)).toBeLessThan(12);
  });

  it("returns null when there is no large page", () => {
    const image = blank(160, 160, 80);
    fillRect(image, 10, 10, 28, 28, 250);
    fillRect(image, 120, 20, 140, 40, 250);
    fillRect(image, 70, 110, 90, 130, 250);
    expect(detectPaperCorners(image)).toBeNull();
  });

  it("returns null for a lighting gradient with no page", () => {
    const image = blank(200, 200, 0);
    for (let y = 0; y < 200; y += 1) {
      for (let x = 0; x < 200; x += 1) {
        const g = Math.round(40 + (x / 199) * 200);
        const i = (y * 200 + x) * 4;
        image.data[i] = g;
        image.data[i + 1] = g;
        image.data[i + 2] = g;
      }
    }
    expect(detectPaperCorners(image, { widthMm: 215.9, heightMm: 279.4 })).toBeNull();
  });

  it("finds a light page on a light desk even with a leftover blob at one corner", () => {
    const image = blank(240, 300, 188);
    const paper = [
      { x: 52, y: 38 },
      { x: 198, y: 30 },
      { x: 208, y: 268 },
      { x: 44, y: 262 },
    ];
    fillConvex(image, paper, 236);
    fillRect(image, 108, 128, 138, 178, 32);
    fillRect(image, 18, 16, 70, 58, 242);
    const result = detectPaperCorners(image, {
      widthMm: 215.9,
      heightMm: 279.4,
    });
    expect(result).not.toBeNull();
    expectOnImage(result!.corners, image);
    for (const target of paper) {
      const p = nearest(result!.corners, target);
      expect(Math.hypot(p.x - target.x, p.y - target.y)).toBeLessThan(8);
    }
  });
});
