import { describe, expect, it } from "vitest";
import {
  applyTransform2D,
  identityTransform2D,
  polygonBounds,
  signedArea,
} from "@gridfinity-studio/document";
import { topTextBoundsPoints, nestGlyphRings } from "./topTextMetrics.js";
import {
  FINGER_NOTCH_DIAMETER_MM,
  FINGER_NOTCH_ABOVE_POCKET_MM,
  FINGER_NOTCH_LENGTH_DEFAULT_MM,
  clampFingerNotchDiameterMm,
  circlePoints,
  fingerNotchByMovingEnd,
  fingerNotchDepthMm,
  fingerNotchEndLocals,
  fingerNotchFromSegment,
  fingerNotchLengthMm,
  fingerNotchDiameterMm,
  fingerNotchPoints,
  fingerNotchPolygon,
  hexagonPoints,
  pocketShapeSizeFromOutline,
  rectanglePoints,
  squarePoints,
  TOP_TEXT_SIZE_MIN_MM,
  TOP_TEXT_SIZE_MAX_MM,
  clampTopTextSizeMm,
  hasTopTextContent,
  sanitizeTopTextContent,
} from "./shapes.js";

describe("finger notch shape", () => {
  it("builds a 40 mm stadium with 20 mm rounded ends", () => {
    const points = fingerNotchPoints();
    const bounds = polygonBounds(points);
    expect(FINGER_NOTCH_DIAMETER_MM).toBe(20);
    expect(FINGER_NOTCH_LENGTH_DEFAULT_MM).toBe(40);
    expect(bounds.maxX - bounds.minX).toBeCloseTo(40, 4);
    expect(bounds.maxY - bounds.minY).toBeCloseTo(20, 4);
    expect(signedArea(points)).toBeGreaterThan(0);
    expect(fingerNotchLengthMm(points)).toBeCloseTo(40, 4);
    expect(fingerNotchDiameterMm(points)).toBeCloseTo(20, 4);
  });

  it("reads a custom slot width from the outline", () => {
    const points = fingerNotchPoints(16, 50);
    expect(fingerNotchDiameterMm(points)).toBeCloseTo(16, 4);
    expect(fingerNotchLengthMm(points)).toBeCloseTo(50, 4);
  });

  it("expands into a longer slot", () => {
    const short = polygonBounds(fingerNotchPoints(22, 22));
    const long = polygonBounds(fingerNotchPoints(22, 80));
    expect(short.maxX - short.minX).toBeCloseTo(22, 4);
    expect(long.maxX - long.minX).toBeCloseTo(80, 4);
    expect(long.maxY - long.minY).toBeCloseTo(22, 4);
  });

  it("sits 2 mm above the tool pocket floor", () => {
    expect(FINGER_NOTCH_ABOVE_POCKET_MM).toBe(2);
    expect(fingerNotchDepthMm(20)).toBe(18);
    expect(fingerNotchDepthMm(1)).toBe(0.4);
  });

  it("stores the outline as a polygon", () => {
    const outline = fingerNotchPolygon("notch-1", 22, 50);
    expect(outline.id).toBe("notch-1");
    expect(outline.points.length).toBeGreaterThan(16);
  });

  it("builds a slot from a drawn segment", () => {
    const horizontal = fingerNotchFromSegment({ x: 0, y: 0 }, { x: 80, y: 0 });
    expect(horizontal.lengthMm).toBeCloseTo(80, 4);
    expect(horizontal.transform.translation.x).toBeCloseTo(40, 4);
    expect(horizontal.transform.translation.y).toBeCloseTo(0, 4);
    expect(horizontal.transform.rotationDeg).toBeCloseTo(0, 4);

    const vertical = fingerNotchFromSegment({ x: 10, y: 10 }, { x: 10, y: 90 });
    expect(vertical.lengthMm).toBeCloseTo(80, 4);
    expect(vertical.transform.translation.x).toBeCloseTo(10, 4);
    expect(vertical.transform.translation.y).toBeCloseTo(50, 4);
    expect(vertical.transform.rotationDeg).toBeCloseTo(90, 4);
  });

  it("clamps finger notch diameter", () => {
    expect(clampFingerNotchDiameterMm(Number.NaN)).toBe(FINGER_NOTCH_DIAMETER_MM);
    expect(clampFingerNotchDiameterMm(1)).toBe(4);
    expect(clampFingerNotchDiameterMm(16)).toBe(16);
    expect(clampFingerNotchDiameterMm(200)).toBe(80);
  });

  it("keeps a custom diameter when the drawn stroke is shorter than the slot", () => {
    const slot = fingerNotchFromSegment({ x: 0, y: 0 }, { x: 5, y: 0 }, 16);
    expect(slot.lengthMm).toBe(16);
    expect(slot.transform.translation.x).toBeCloseTo(8, 4);
  });

  it("keeps the start end fixed when the drawn stroke is shorter than the diameter", () => {
    const slot = fingerNotchFromSegment({ x: 0, y: 0 }, { x: 5, y: 0 });
    expect(slot.lengthMm).toBe(FINGER_NOTCH_DIAMETER_MM);
    expect(slot.transform.translation.x).toBeCloseTo(FINGER_NOTCH_DIAMETER_MM / 2, 4);
    const ends = fingerNotchEndLocals(slot.lengthMm);
    const minus = applyTransform2D(ends.minus, slot.transform);
    expect(minus.x).toBeCloseTo(0, 4);
    expect(minus.y).toBeCloseTo(0, 4);
  });

  it("resizes and rotates from one end while keeping the other fixed", () => {
    const length = 40;
    const transform = identityTransform2D();
    const before = fingerNotchEndLocals(length);
    const minusBefore = applyTransform2D(before.minus, transform);
    const moved = fingerNotchByMovingEnd(length, transform, "plus", {
      x: 50,
      y: 12,
    });
    const after = fingerNotchEndLocals(moved.lengthMm);
    const minusAfter = applyTransform2D(after.minus, moved.transform);
    const plusAfter = applyTransform2D(after.plus, moved.transform);
    expect(minusAfter.x).toBeCloseTo(minusBefore.x, 4);
    expect(minusAfter.y).toBeCloseTo(minusBefore.y, 4);
    expect(plusAfter.x).toBeCloseTo(50, 4);
    expect(plusAfter.y).toBeCloseTo(12, 4);
    expect(moved.lengthMm).toBeCloseTo(Math.hypot(70, 12), 4);
    expect(moved.transform.rotationDeg).toBeCloseTo(
      (Math.atan2(12, 70) * 180) / Math.PI,
      4,
    );
  });
});

describe("pocket shapes", () => {
  it("builds a circle with the requested diameter", () => {
    const points = circlePoints(24);
    const bounds = polygonBounds(points);
    expect(bounds.maxX - bounds.minX).toBeCloseTo(24, 3);
    expect(bounds.maxY - bounds.minY).toBeCloseTo(24, 3);
    expect(signedArea(points)).toBeGreaterThan(0);
  });

  it("builds square, rectangle, and hexagon outlines", () => {
    const square = polygonBounds(squarePoints(18));
    expect(square.maxX - square.minX).toBeCloseTo(18, 4);
    expect(square.maxY - square.minY).toBeCloseTo(18, 4);

    const rect = polygonBounds(rectanglePoints(30, 12));
    expect(rect.maxX - rect.minX).toBeCloseTo(30, 4);
    expect(rect.maxY - rect.minY).toBeCloseTo(12, 4);

    const hex = polygonBounds(hexagonPoints(20));
    expect(Math.min(hex.maxX - hex.minX, hex.maxY - hex.minY)).toBeCloseTo(
      20,
      3,
    );
    expect(signedArea(hexagonPoints(20))).toBeGreaterThan(0);
  });

  it("round-trips size from generated outlines", () => {
    expect(
      pocketShapeSizeFromOutline("circle", circlePoints(22)).sizeMm,
    ).toBeCloseTo(22, 3);
    expect(
      pocketShapeSizeFromOutline("square", squarePoints(16)).sizeMm,
    ).toBeCloseTo(16, 4);
    const rect = pocketShapeSizeFromOutline(
      "rectangle",
      rectanglePoints(28, 14),
    );
    expect(rect.widthMm).toBeCloseTo(28, 4);
    expect(rect.depthMm).toBeCloseTo(14, 4);
    expect(
      pocketShapeSizeFromOutline("hexagon", hexagonPoints(18)).sizeMm,
    ).toBeCloseTo(18, 3);
  });
});

describe("top text bounds", () => {
  it("clamps letter height for printability", () => {
    expect(clampTopTextSizeMm(2)).toBe(TOP_TEXT_SIZE_MIN_MM);
    expect(clampTopTextSizeMm(8)).toBe(8);
    expect(clampTopTextSizeMm(999)).toBe(TOP_TEXT_SIZE_MAX_MM);
  });

  it("preserves spaces and allows empty content", () => {
    expect(sanitizeTopTextContent("Hello world")).toBe("Hello world");
    expect(sanitizeTopTextContent("Hello  world")).toBe("Hello  world");
    expect(sanitizeTopTextContent("")).toBe("");
    expect(sanitizeTopTextContent("   ")).toBe("   ");
    expect(hasTopTextContent("   ")).toBe(false);
    expect(hasTopTextContent("A")).toBe(true);
  });

  it("grows the outline with content and size", () => {
    const short = polygonBounds(topTextBoundsPoints("A", 8));
    const long = polygonBounds(topTextBoundsPoints("ABCDEF", 8));
    const tall = polygonBounds(topTextBoundsPoints("A", 16));
    expect(long.maxX - long.minX).toBeGreaterThan(short.maxX - short.minX);
    expect(tall.maxY - tall.minY).toBeGreaterThan(short.maxY - short.minY);
    expect(tall.maxY - tall.minY).toBeGreaterThan(10);
  });

  it("nests counter rings as holes inside outer contours", () => {
    const outer = [
      { x: 10, y: -10 },
      { x: 10, y: 10 },
      { x: -10, y: 10 },
      { x: -10, y: -10 },
    ];
    const hole = [
      { x: 3, y: -3 },
      { x: 3, y: 3 },
      { x: -3, y: 3 },
      { x: -3, y: -3 },
    ];
    const nested = nestGlyphRings([outer, hole]);
    expect(nested).toHaveLength(1);
    expect(nested[0]!.holes).toHaveLength(1);
  });
});
