import { describe, expect, it } from "vitest";
import { identityTransform2D, type Tool } from "@gridfinity-studio/document";
import {
  imageSegmentLengthMm,
  nextSelectedVertices,
  selectTraceVertex,
  toolVertexImagePoint,
  sameTraceVertex,
} from "./insertPhotoMath";

const vertex = (
  pointIndex: number,
  toolId = "tool",
  outlineIndex = 0,
) => ({ toolId, outlineIndex, pointIndex });

describe("selectTraceVertex", () => {
  it("selects the first point, then a second on the same tool", () => {
    const one = selectTraceVertex([], vertex(0));
    expect(one).toEqual([vertex(0)]);
    expect(selectTraceVertex(one, vertex(3))).toEqual([vertex(0), vertex(3)]);
  });

  it("toggles a point off when clicked again", () => {
    expect(selectTraceVertex([vertex(0)], vertex(0))).toEqual([]);
    expect(selectTraceVertex([vertex(0), vertex(3)], vertex(0))).toEqual([
      vertex(3),
    ]);
  });

  it("starts a new pair when the tool changes", () => {
    expect(selectTraceVertex([vertex(0, "a")], vertex(1, "b"))).toEqual([
      vertex(1, "b"),
    ]);
  });

  it("replaces the second point when a third is chosen", () => {
    expect(
      selectTraceVertex([vertex(0), vertex(1)], vertex(4)),
    ).toEqual([vertex(0), vertex(4)]);
  });
});

describe("nextSelectedVertices", () => {
  it("keeps a single point while editing the trace", () => {
    expect(nextSelectedVertices([], vertex(0), false)).toEqual([vertex(0)]);
    expect(nextSelectedVertices([vertex(0)], vertex(3), false)).toEqual([
      vertex(3),
    ]);
    expect(
      nextSelectedVertices([vertex(0), vertex(3)], vertex(4), false),
    ).toEqual([vertex(4)]);
  });

  it("builds a pair only while measuring a known length", () => {
    const one = nextSelectedVertices([], vertex(0), true);
    expect(one).toEqual([vertex(0)]);
    expect(nextSelectedVertices(one, vertex(3), true)).toEqual([
      vertex(0),
      vertex(3),
    ]);
  });
});

describe("sameTraceVertex", () => {
  it("compares tool, outline, and index", () => {
    expect(sameTraceVertex(vertex(1), vertex(1))).toBe(true);
    expect(sameTraceVertex(vertex(1), vertex(2))).toBe(false);
  });
});

describe("imageSegmentLengthMm", () => {
  it("reports world millimetres between two image points", () => {
    const mm = imageSegmentLengthMm(
      { x: 10, y: 0 },
      { x: 50, y: 0 },
      {
        id: "c",
        assetId: "photo",
        referenceLengthMm: 100,
        referenceSegment: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 } },
        homography: [0.5, 0, 0, 0, 0.5, 0, 0, 0, 1],
      },
    );
    expect(mm).toBeCloseTo(20);
  });
});

describe("toolVertexImagePoint", () => {
  it("reads an image-space outline vertex", () => {
    const tool: Tool = {
      id: "tool",
      name: "Wrench",
      outlines: [
        {
          id: "o",
          points: [
            { x: 8, y: 4 },
            { x: 20, y: 4 },
          ],
        },
      ],
      transform: identityTransform2D(),
      depthProfile: { kind: "constant", depthMm: 10 },
      outlineSpace: "image",
      sourceAssetId: "photo",
    };
    expect(toolVertexImagePoint(tool, vertex(1), undefined)).toEqual({
      x: 20,
      y: 4,
    });
  });
});
