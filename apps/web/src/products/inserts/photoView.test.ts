import { describe, expect, it } from "vitest";
import {
  canvasToImage,
  clampPhotoView,
  fitPhotoView,
  panPhotoView,
  zoomPhotoViewAt,
} from "./photoView";

describe("fitPhotoView", () => {
  it("fits the whole photo in the viewport without cropping", () => {
    const view = fitPhotoView(800, 400, 4000, 3000, 0);
    expect(view.scale).toBeCloseTo(400 / 3000);
    expect(4000 * view.scale).toBeLessThanOrEqual(800 + 1e-6);
    expect(3000 * view.scale).toBeLessThanOrEqual(400 + 1e-6);
    expect(view.panX).toBeCloseTo((800 - 4000 * view.scale) / 2);
    expect(view.panY).toBeCloseTo(0);
  });
});

describe("zoomPhotoViewAt", () => {
  it("keeps the image point under the cursor fixed", () => {
    const start = fitPhotoView(800, 600, 2000, 1500, 0);
    const cursor = { x: 200, y: 150 };
    const before = canvasToImage(start, cursor.x, cursor.y);
    const zoomed = zoomPhotoViewAt(start, 2, cursor.x, cursor.y, 800, 600, 2000, 1500);
    const after = canvasToImage(zoomed, cursor.x, cursor.y);
    expect(zoomed.scale).toBeCloseTo(start.scale * 2);
    expect(after.x).toBeCloseTo(before.x, 5);
    expect(after.y).toBeCloseTo(before.y, 5);
  });
});

describe("panPhotoView", () => {
  it("shifts the photo in screen space", () => {
    const start = { scale: 0.5, panX: 10, panY: 20 };
    const moved = panPhotoView(start, 8, -4, 800, 600, 2000, 1500);
    expect(moved.panX).toBeCloseTo(18);
    expect(moved.panY).toBeCloseTo(16);
  });
});

describe("clampPhotoView", () => {
  it("keeps some of the photo on screen", () => {
    const clamped = clampPhotoView(
      { scale: 1, panX: 5000, panY: -4000 },
      800,
      600,
      2000,
      1500,
    );
    expect(clamped.panX).toBeLessThan(800);
    expect(clamped.panY).toBeGreaterThan(-1500);
  });
});
