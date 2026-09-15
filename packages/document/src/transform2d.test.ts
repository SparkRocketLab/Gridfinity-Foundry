import { describe, expect, it } from "vitest";
import { createEmptyDocument, identityTransform2D } from "./create.js";
import type { Calibration, Tool } from "./types.js";
import {
  applyTransform2D,
  closestPointOnSegment,
  imagePointToWorldMm,
  insertPointOnNearestEdge,
  invertTransform2D,
  migratePhotoToolsToImageSpace,
  nearestClosedEdge,
  offsetPolygon,
  photoToolToImageSpace,
  polygonBounds,
  polygonSelfIntersects,
  polygonsOverlap,
  findToolOutlineIssues,
  findTraceOutlineIssues,
  findLayoutOutlineIssues,
  findLayoutBoundsIssues,
  removeOutlinePoint,
  signedArea,
  toolInWorldSpace,
  toolOutlineBounds,
  toolOutlinesInWorld,
  worldPointToImage,
} from "./transform2d.js";

describe("applyTransform2D", () => {
  it("translates, rotates 90°, and mirrors", () => {
    const p = applyTransform2D(
      { x: 10, y: 0 },
      {
        translation: { x: 5, y: 7 },
        rotationDeg: 90,
        scale: { x: 1, y: 1 },
        mirrored: false,
      },
    );
    expect(p.x).toBeCloseTo(5);
    expect(p.y).toBeCloseTo(17);

    const mirrored = applyTransform2D(
      { x: 10, y: 2 },
      {
        ...identityTransform2D(),
        mirrored: true,
      },
    );
    expect(mirrored.x).toBeCloseTo(-10);
    expect(mirrored.y).toBeCloseTo(2);

    const xf = {
      translation: { x: 5, y: 7 },
      rotationDeg: 90,
      scale: { x: 1, y: 1 },
      mirrored: false,
    };
    const original = { x: 10, y: 3 };
    expect(invertTransform2D(applyTransform2D(original, xf), xf).x).toBeCloseTo(10);
    expect(invertTransform2D(applyTransform2D(original, xf), xf).y).toBeCloseTo(3);
  });
});

describe("offsetPolygon", () => {
  it("expands a CCW square", () => {
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(signedArea(square)).toBeGreaterThan(0);
    const grown = offsetPolygon(square, 1);
    const bounds = polygonBounds(grown);
    expect(bounds.minX).toBeLessThan(0);
    expect(bounds.maxX).toBeGreaterThan(10);
    expect(bounds.minY).toBeLessThan(0);
    expect(bounds.maxY).toBeGreaterThan(10);
    expect(polygonSelfIntersects(grown)).toBe(false);
  });

  it("does not self-intersect a concave notch", () => {
    const notch = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 24 },
      { x: 12, y: 24 },
      { x: 12, y: 6 },
      { x: 8, y: 6 },
      { x: 8, y: 24 },
      { x: 0, y: 24 },
    ];
    const grown = offsetPolygon(notch, 3);
    expect(grown.length).toBeGreaterThanOrEqual(3);
    expect(polygonSelfIntersects(grown)).toBe(false);
  });

  it("does not self-intersect a noisy traced outline", () => {
    const noisy: Array<{ x: number; y: number }> = [{ x: 0, y: 0 }];
    for (let y = 0; y <= 80; y += 1) {
      noisy.push({
        x: 16 + (y % 2 === 0 ? 0.45 : -0.35),
        y,
      });
    }
    noisy.push({ x: 0, y: 80 });
    const grown = offsetPolygon(noisy, 3);
    expect(grown.length).toBeGreaterThanOrEqual(3);
    expect(grown.length).toBeLessThan(noisy.length);
    expect(polygonSelfIntersects(grown)).toBe(false);
    const bounds = polygonBounds(grown);
    expect(bounds.minX).toBeLessThan(0.5);
    expect(bounds.maxX).toBeGreaterThan(16);
  });

  it("closes a thin waist without leftover loops", () => {
    const waist = [
      { x: 0, y: 0 },
      { x: 16, y: 0 },
      { x: 16, y: 22 },
      { x: 10, y: 22 },
      { x: 10, y: 38 },
      { x: 16, y: 38 },
      { x: 16, y: 60 },
      { x: 0, y: 60 },
      { x: 0, y: 38 },
      { x: 6, y: 38 },
      { x: 6, y: 22 },
      { x: 0, y: 22 },
    ];
    const grown = offsetPolygon(waist, 3);
    expect(polygonSelfIntersects(grown)).toBe(false);
  });
});

describe("polygonSelfIntersects", () => {
  it("detects a bowtie", () => {
    expect(
      polygonSelfIntersects([
        { x: 0, y: 0 },
        { x: 4, y: 4 },
        { x: 4, y: 0 },
        { x: 0, y: 4 },
      ]),
    ).toBe(true);
  });

  it("accepts a simple rectangle", () => {
    expect(
      polygonSelfIntersects([
        { x: 0, y: 0 },
        { x: 8, y: 0 },
        { x: 8, y: 3 },
        { x: 0, y: 3 },
      ]),
    ).toBe(false);
  });
});

describe("polygonsOverlap", () => {
  it("detects overlapping squares", () => {
    expect(
      polygonsOverlap(
        [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
          { x: 10, y: 10 },
          { x: 0, y: 10 },
        ],
        [
          { x: 6, y: 6 },
          { x: 16, y: 6 },
          { x: 16, y: 16 },
          { x: 6, y: 16 },
        ],
      ),
    ).toBe(true);
  });

  it("ignores separated squares", () => {
    expect(
      polygonsOverlap(
        [
          { x: 0, y: 0 },
          { x: 4, y: 0 },
          { x: 4, y: 4 },
          { x: 0, y: 4 },
        ],
        [
          { x: 20, y: 0 },
          { x: 24, y: 0 },
          { x: 24, y: 4 },
          { x: 20, y: 4 },
        ],
      ),
    ).toBe(false);
  });
});

describe("findTraceOutlineIssues", () => {
  it("reports a self-intersecting trace", () => {
    const tool = squareTool("image", [
      { x: 0, y: 0 },
      { x: 8, y: 8 },
      { x: 8, y: 0 },
      { x: 0, y: 8 },
    ]);
    tool.id = "bow";
    tool.name = "Bow";
    const issues = findTraceOutlineIssues([tool]);
    expect(issues.some((issue) => issue.kind === "self-intersection")).toBe(
      true,
    );
  });

  it("reports overlapping traces on the photo", () => {
    const a = squareTool("image", [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ]);
    const b = squareTool("image", [
      { x: 6, y: 6 },
      { x: 16, y: 6 },
      { x: 16, y: 16 },
      { x: 6, y: 16 },
    ]);
    a.id = "a";
    a.name = "One";
    b.id = "b";
    b.name = "Two";
    expect(
      findTraceOutlineIssues([a, b]).some((issue) => issue.kind === "overlap"),
    ).toBe(true);
  });
});

describe("findLayoutOutlineIssues", () => {
  it("reports two tools whose offsets collide", () => {
    const a = squareTool("world", [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 8 },
      { x: 0, y: 8 },
    ]);
    const b = squareTool("world", [
      { x: 11, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 8 },
      { x: 11, y: 8 },
    ]);
    a.id = "a";
    a.name = "One";
    a.clearanceMm = 2;
    b.id = "b";
    b.name = "Two";
    b.clearanceMm = 2;
    const issues = findLayoutOutlineIssues([a, b]);
    expect(issues.some((issue) => issue.kind === "overlap")).toBe(true);
  });

  it("does not flag an offset that pinched and was expanded", () => {
    const tool = squareTool("world", [
      { x: 0, y: 0 },
      { x: 16, y: 0 },
      { x: 16, y: 22 },
      { x: 10, y: 22 },
      { x: 10, y: 38 },
      { x: 16, y: 38 },
      { x: 16, y: 60 },
      { x: 0, y: 60 },
      { x: 0, y: 38 },
      { x: 6, y: 38 },
      { x: 6, y: 22 },
      { x: 0, y: 22 },
    ]);
    tool.id = "waist";
    tool.name = "Waist";
    tool.clearanceMm = 3;
    expect(findLayoutOutlineIssues([tool])).toEqual([]);
  });

  it("allows a finger notch to cross a tool pocket", () => {
    const tool = squareTool("world", [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 12 },
      { x: 0, y: 12 },
    ]);
    tool.id = "tool";
    tool.name = "Wrench";
    const notch = squareTool("world", [
      { x: 8, y: -4 },
      { x: 40, y: -4 },
      { x: 40, y: 8 },
      { x: 8, y: 8 },
    ]);
    notch.id = "notch";
    notch.name = "Finger notch";
    notch.builtinShape = "fingerNotch";
    expect(findLayoutOutlineIssues([tool, notch])).toEqual([]);
  });

  it("flags top text that overlaps a cutout", () => {
    const tool = squareTool("world", [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 12 },
      { x: 0, y: 12 },
    ]);
    tool.id = "tool";
    tool.name = "Wrench";
    const label = squareTool("world", [
      { x: 5, y: 2 },
      { x: 25, y: 2 },
      { x: 25, y: 10 },
      { x: 5, y: 10 },
    ]);
    label.id = "label";
    label.name = "Label";
    label.builtinShape = "topText";
    label.topText = { content: "Label", sizeMm: 8 };
    expect(
      findLayoutOutlineIssues([tool, label]).some(
        (issue) => issue.kind === "overlap",
      ),
    ).toBe(true);
  });

  it("allows top text that does not overlap cutouts", () => {
    const tool = squareTool("world", [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 12 },
      { x: 0, y: 12 },
    ]);
    tool.id = "tool";
    tool.name = "Wrench";
    const label = squareTool("world", [
      { x: 0, y: 20 },
      { x: 24, y: 20 },
      { x: 24, y: 28 },
      { x: 0, y: 28 },
    ]);
    label.id = "label";
    label.name = "Label";
    label.builtinShape = "topText";
    expect(findLayoutOutlineIssues([tool, label])).toEqual([]);
  });
});

describe("findLayoutBoundsIssues", () => {
  it("flags tools outside the bin footprint", () => {
    const tool = squareTool("world", [
      { x: 40, y: 0 },
      { x: 60, y: 0 },
      { x: 60, y: 12 },
      { x: 40, y: 12 },
    ]);
    tool.id = "tool";
    tool.name = "Wrench";
    expect(
      findLayoutBoundsIssues([tool], { widthMm: 41.5, depthMm: 41.5 }, 0),
    ).toEqual([{ kind: "out-of-bin", toolId: "tool", name: "Wrench" }]);
  });

  it("flags tools under the stacking lip inset", () => {
    const tool = squareTool("world", [
      { x: 0, y: 5 },
      { x: 20, y: 5 },
      { x: 20, y: 15 },
      { x: 0, y: 15 },
    ]);
    tool.id = "tool";
    tool.name = "Wrench";
    expect(
      findLayoutBoundsIssues([tool], { widthMm: 41.5, depthMm: 41.5 }, 2.6),
    ).toEqual([{ kind: "under-lip", toolId: "tool", name: "Wrench" }]);
  });

  it("ignores finger notches that cross the rim", () => {
    const notch = squareTool("world", [
      { x: -2, y: 10 },
      { x: 20, y: 10 },
      { x: 20, y: 18 },
      { x: -2, y: 18 },
    ]);
    notch.id = "notch";
    notch.name = "Finger notch";
    notch.builtinShape = "fingerNotch";
    expect(
      findLayoutBoundsIssues([notch], { widthMm: 41.5, depthMm: 41.5 }, 2.6),
    ).toEqual([]);
  });

  it("allows top text on the rim under the lip inset", () => {
    const label = squareTool("world", [
      { x: 0.5, y: 5 },
      { x: 20, y: 5 },
      { x: 20, y: 13 },
      { x: 0.5, y: 13 },
    ]);
    label.id = "label";
    label.name = "Label";
    label.builtinShape = "topText";
    expect(
      findLayoutBoundsIssues([label], { widthMm: 41.5, depthMm: 41.5 }, 2.6),
    ).toEqual([]);
  });
});

describe("findToolOutlineIssues", () => {
  it("reports two tools whose offsets collide", () => {
    const a = squareTool("world", [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 8 },
      { x: 0, y: 8 },
    ]);
    const b = squareTool("world", [
      { x: 11, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 8 },
      { x: 11, y: 8 },
    ]);
    a.id = "a";
    a.name = "One";
    a.clearanceMm = 2;
    b.id = "b";
    b.name = "Two";
    b.clearanceMm = 2;
    const issues = findToolOutlineIssues([a, b]);
    expect(issues.some((issue) => issue.kind === "overlap")).toBe(true);
  });

  it("ignores separated tools", () => {
    const a = squareTool("world", [
      { x: 0, y: 0 },
      { x: 8, y: 0 },
      { x: 8, y: 8 },
      { x: 0, y: 8 },
    ]);
    const b = squareTool("world", [
      { x: 20, y: 0 },
      { x: 28, y: 0 },
      { x: 28, y: 8 },
      { x: 20, y: 8 },
    ]);
    a.id = "a";
    a.name = "One";
    b.id = "b";
    b.name = "Two";
    expect(findToolOutlineIssues([a, b])).toEqual([]);
  });
});

describe("toolOutlineBounds", () => {
  it("includes clearance and translation", () => {
    const bounds = toolOutlineBounds(
      [
        {
          id: "p",
          points: [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
            { x: 10, y: 4 },
            { x: 0, y: 4 },
          ],
        },
      ],
      { ...identityTransform2D(), translation: { x: 3, y: 1 } },
      1,
    );
    expect(bounds.minX).toBeLessThan(3);
    expect(bounds.maxX).toBeGreaterThan(13);
    expect(bounds.minY).toBeLessThan(1);
    expect(bounds.maxY).toBeGreaterThan(5);
  });
});

describe("closestPointOnSegment", () => {
  it("clamps to the endpoints and projects onto the interior", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 10, y: 0 };
    const mid = closestPointOnSegment({ x: 4, y: 3 }, a, b);
    expect(mid.t).toBeCloseTo(0.4);
    expect(mid.point.x).toBeCloseTo(4);
    expect(mid.point.y).toBeCloseTo(0);
    expect(mid.dist).toBeCloseTo(3);

    const before = closestPointOnSegment({ x: -2, y: 1 }, a, b);
    expect(before.t).toBe(0);
    expect(before.point).toEqual(a);

    const after = closestPointOnSegment({ x: 12, y: 1 }, a, b);
    expect(after.t).toBe(1);
    expect(after.point).toEqual(b);
  });
});

describe("nearestClosedEdge", () => {
  it("picks the closest segment, not the nearest edge midpoint", () => {
    const ring = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 10 },
      { x: 0, y: 10 },
    ];
    const hit = nearestClosedEdge({ x: 90, y: 1 }, ring);
    expect(hit).not.toBeNull();
    expect(hit!.edgeIndex).toBe(0);
    expect(hit!.dist).toBeCloseTo(1);
  });
});

describe("insertPointOnNearestEdge", () => {
  it("inserts between the two endpoints of the closest line", () => {
    const ring = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 10 },
      { x: 0, y: 10 },
    ];
    const next = insertPointOnNearestEdge(ring, { x: 90, y: 2 });
    expect(next).toHaveLength(5);
    expect(next[1]).toEqual({ x: 90, y: 2 });
    expect(next[0]).toEqual({ x: 0, y: 0 });
    expect(next[2]).toEqual({ x: 100, y: 0 });
  });
});

describe("removeOutlinePoint", () => {
  it("removes a vertex but keeps at least a triangle", () => {
    const ring = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 8 },
      { x: 0, y: 8 },
    ];
    const next = removeOutlinePoint(ring, 2);
    expect(next).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 0, y: 8 },
    ]);
    expect(removeOutlinePoint(next!, 0)).toBeNull();
  });
});

function scaleCalibration(scale: number): Calibration {
  return {
    id: "c",
    assetId: "photo",
    referenceLengthMm: 100,
    referenceSegment: { a: { x: 0, y: 0 }, b: { x: 100, y: 0 } },
    homography: [scale, 0, 0, 0, scale, 0, 0, 0, 1],
  };
}

function squareTool(
  outlineSpace: Tool["outlineSpace"],
  points: Array<{ x: number; y: number }>,
): Tool {
  return {
    id: "t1",
    name: "hex",
    outlineSpace,
    sourceAssetId: "photo",
    outlines: [{ id: "o", points }],
    transform: identityTransform2D(),
    depthProfile: { kind: "constant", depthMm: 10 },
  };
}

const imageSquare = [
  { x: 100, y: 40 },
  { x: 180, y: 40 },
  { x: 180, y: 90 },
  { x: 100, y: 90 },
];

describe("toolOutlinesInWorld", () => {
  it("keeps image-space vertices put when the paper homography changes", () => {
    const tool = squareTool("image", imageSquare);
    const half = toolOutlinesInWorld(tool, scaleCalibration(0.5));
    const quarter = toolOutlinesInWorld(tool, scaleCalibration(0.25));

    expect(tool.outlines[0]!.points[0]).toEqual({ x: 100, y: 40 });
    expect(half[0]!.points[0]!.x).toBeCloseTo(50);
    expect(half[0]!.points[0]!.y).toBeCloseTo(20);
    expect(quarter[0]!.points[0]!.x).toBeCloseTo(25);
    expect(quarter[0]!.points[0]!.y).toBeCloseTo(10);
  });

  it("leaves world-space outlines in millimetres", () => {
    const mm = [
      { x: 12, y: 8 },
      { x: 30, y: 8 },
      { x: 30, y: 18 },
      { x: 12, y: 18 },
    ];
    const tool = squareTool("world", mm);
    const mapped = toolOutlinesInWorld(tool, scaleCalibration(0.5));
    expect(mapped[0]!.points[0]).toEqual({ x: 12, y: 8 });
  });

  it("round-trips image pixels through the current calibration", () => {
    const cal = scaleCalibration(0.5);
    const img = { x: 80, y: 40 };
    const world = imagePointToWorldMm(img, cal);
    expect(world.x).toBeCloseTo(40);
    expect(world.y).toBeCloseTo(20);
    const back = worldPointToImage(world, cal);
    expect(back.x).toBeCloseTo(80);
    expect(back.y).toBeCloseTo(40);
  });
});

describe("toolInWorldSpace", () => {
  it("maps a photo tool for layout without mutating stored pixels", () => {
    const tool = squareTool("image", imageSquare);
    const world = toolInWorldSpace(tool, [scaleCalibration(0.5)]);
    expect(world.outlineSpace).toBe("world");
    expect(world.outlines[0]!.points[0]!.x).toBeCloseTo(50);
    expect(tool.outlines[0]!.points[0]).toEqual({ x: 100, y: 40 });
  });
});

describe("photoToolToImageSpace", () => {
  it("converts stored millimetre traces back onto the photo", () => {
    const tool = squareTool("world", [
      { x: 50, y: 20 },
      { x: 90, y: 20 },
      { x: 90, y: 45 },
      { x: 50, y: 45 },
    ]);
    const image = photoToolToImageSpace(tool, scaleCalibration(0.5));
    expect(image.outlineSpace).toBe("image");
    expect(image.outlines[0]!.points[0]!.x).toBeCloseTo(100);
    expect(image.outlines[0]!.points[0]!.y).toBeCloseTo(40);
  });

  it("migrates photo-sourced tools in a document", () => {
    const doc = createEmptyDocument();
    const next = migratePhotoToolsToImageSpace({
      ...doc,
      calibrations: [scaleCalibration(0.5)],
      tools: [
        squareTool("world", [
          { x: 50, y: 20 },
          { x: 90, y: 20 },
          { x: 90, y: 45 },
          { x: 50, y: 45 },
        ]),
      ],
    });
    expect(next.tools[0]!.outlineSpace).toBe("image");
    expect(next.tools[0]!.outlines[0]!.points[0]!.x).toBeCloseTo(100);
  });
});

