import { describe, expect, it } from "vitest";
import { computeHomography, applyHomography, invertHomography, similarityFromSegment, homographyWithKnownLength } from "./homography.js";
import { maskToPolygons } from "./maskToPolygons.js";
import { floodFillTrace } from "./floodFill.js";
import { paperPreset, paperWorldCorners } from "./paper.js";
import { createVisionBackend, StubVisionBackend } from "./index.js";

describe("homography", () => {
  it("round-trips four point pairs", () => {
    const src = [
      { x: 10, y: 20 },
      { x: 210, y: 25 },
      { x: 200, y: 320 },
      { x: 8, y: 310 },
    ];
    const dst = paperWorldCorners(paperPreset("letter"));
    const h = computeHomography(src, dst);
    for (let i = 0; i < 4; i += 1) {
      const mapped = applyHomography(h, src[i]!);
      expect(mapped.x).toBeCloseTo(dst[i]!.x, 4);
      expect(mapped.y).toBeCloseTo(dst[i]!.y, 4);
    }
    const inv = invertHomography(h);
    const back = applyHomography(inv, dst[2]!);
    expect(back.x).toBeCloseTo(src[2]!.x, 3);
    expect(back.y).toBeCloseTo(src[2]!.y, 3);
  });

  it("builds a similarity from a known segment", () => {
    const h = similarityFromSegment(
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      50,
      200,
      false,
    );
    const p = applyHomography(h, { x: 100, y: 0 });
    expect(p.x).toBeCloseTo(50);
    expect(p.y).toBeCloseTo(0);
  });

  it("scales a homography so two image points match a known length", () => {
    const paper = computeHomography(
      [
        { x: 0, y: 400 },
        { x: 200, y: 400 },
        { x: 200, y: 0 },
        { x: 0, y: 0 },
      ],
      paperWorldCorners(paperPreset("letter")),
    );
    const a = { x: 20, y: 200 };
    const b = { x: 180, y: 200 };
    const before = applyHomography(paper, a);
    const after = applyHomography(paper, b);
    const current = Math.hypot(after.x - before.x, after.y - before.y);
    expect(current).toBeGreaterThan(10);
    const refined = homographyWithKnownLength(paper, a, b, 80);
    const ra = applyHomography(refined, a);
    const rb = applyHomography(refined, b);
    expect(Math.hypot(rb.x - ra.x, rb.y - ra.y)).toBeCloseTo(80, 5);
    expect(ra.x / before.x).toBeCloseTo(80 / current, 5);
  });

  it("scales an axis-aligned calibration about the origin", () => {
    const h: number[] = [0.5, 0, 0, 0, 0.5, 0, 0, 0, 1];
    const refined = homographyWithKnownLength(
      h,
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      80,
    );
    const a = applyHomography(refined, { x: 0, y: 0 });
    const b = applyHomography(refined, { x: 100, y: 0 });
    expect(a.x).toBeCloseTo(0);
    expect(a.y).toBeCloseTo(0);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(80);
  });
});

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
});

describe("floodFillTrace", () => {
  it("extracts a contrasting square from a click", () => {
    const width = 32;
    const height = 32;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 240;
      data[i + 1] = 240;
      data[i + 2] = 240;
      data[i + 3] = 255;
    }
    for (let y = 8; y < 24; y += 1) {
      for (let x = 8; x < 24; x += 1) {
        const i = (y * width + x) * 4;
        data[i] = 20;
        data[i + 1] = 20;
        data[i + 2] = 20;
      }
    }
    const result = floodFillTrace(
      { width, height, data },
      [{ x: 16, y: 16, label: 1 }],
    );
    expect(result.polygons.length).toBeGreaterThan(0);
    expect(result.polygons[0]!.points.length).toBeGreaterThanOrEqual(3);
  });
});

describe("createVisionBackend", () => {
  it("returns a stub in Node", async () => {
    const backend = createVisionBackend();
    expect(backend).toBeInstanceOf(StubVisionBackend);
    const suggestion = await backend.trace({ imageUri: "test" });
    expect(suggestion.polygons).toEqual([]);
  });
});
