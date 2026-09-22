import { describe, expect, it } from "vitest";
import {
  applyTransform2D,
  identityTransform2D,
  type Tool,
  type Vec2,
} from "@gridfinity-studio/document";
import {
  cutoutDrawTransform,
  shouldOverlayToolPhoto,
  toolPhotoSignature,
  warpToolCutout,
} from "./layoutToolPhoto";

function solidImage(
  width: number,
  height: number,
  rgb: [number, number, number],
): { width: number; height: number; data: Uint8ClampedArray } {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = rgb[0];
    data[i * 4 + 1] = rgb[1];
    data[i * 4 + 2] = rgb[2];
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
}

function splitImage(width: number, height: number): {
  width: number;
  height: number;
  data: Uint8ClampedArray;
} {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const left = x < width / 2;
      data[i] = left ? 220 : 20;
      data[i + 1] = left ? 40 : 180;
      data[i + 2] = left ? 40 : 60;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

function pixelAt(
  cutout: { width: number; data: Uint8ClampedArray },
  x: number,
  y: number,
): [number, number, number, number] {
  const i = (y * cutout.width + x) * 4;
  return [
    cutout.data[i]!,
    cutout.data[i + 1]!,
    cutout.data[i + 2]!,
    cutout.data[i + 3]!,
  ];
}

function squareTool(over: Partial<Tool> = {}): Tool {
  return {
    id: "tool-1",
    name: "Wrench",
    outlines: [
      {
        id: "outline-1",
        points: [
          { x: 2, y: 2 },
          { x: 6, y: 2 },
          { x: 6, y: 6 },
          { x: 2, y: 6 },
        ],
      },
    ],
    transform: identityTransform2D(),
    depthProfile: { kind: "constant", depthMm: 10 },
    sourceAssetId: "photo",
    outlineSpace: "world",
    ...over,
  };
}

describe("shouldOverlayToolPhoto", () => {
  it("overlays photo traces and skips layout primitives", () => {
    expect(shouldOverlayToolPhoto(squareTool())).toBe(true);
    expect(
      shouldOverlayToolPhoto(squareTool({ builtinShape: "circle" })),
    ).toBe(false);
    expect(
      shouldOverlayToolPhoto(squareTool({ sourceAssetId: undefined })),
    ).toBe(false);
    expect(
      shouldOverlayToolPhoto(squareTool({ builtinShape: "fingerNotch" })),
    ).toBe(false);
  });
});

describe("toolPhotoSignature", () => {
  it("ignores layout transform and trace offset", () => {
    const tool = squareTool({
      transform: { ...identityTransform2D(), translation: { x: 12, y: 3 } },
      clearanceMm: 1.5,
    });
    const moved = squareTool({
      transform: { ...identityTransform2D(), rotationDeg: 40 },
      clearanceMm: 4.5,
    });
    expect(toolPhotoSignature(tool)).toBe(toolPhotoSignature(moved));
  });

  it("changes when the traced vector changes", () => {
    const tool = squareTool();
    const edited = squareTool({
      outlines: [
        {
          id: "outline-1",
          points: [
            { x: 2, y: 2 },
            { x: 8, y: 2 },
            { x: 8, y: 6 },
            { x: 2, y: 6 },
          ],
        },
      ],
    });
    expect(toolPhotoSignature(tool)).not.toBe(toolPhotoSignature(edited));
  });
});

describe("warpToolCutout", () => {
  it("keeps photo pixels inside the vector and clears pixels outside it", () => {
    const source = solidImage(8, 8, [200, 30, 40]);
    const cutout = warpToolCutout({
      source,
      imageToWorld: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      outlines: squareTool().outlines,
      pxPerMm: 1,
    });
    expect(cutout).not.toBeNull();
    const inside = pixelAt(
      cutout!,
      Math.round((4 - cutout!.originX) / cutout!.mmPerPx),
      Math.round((cutout!.originY - 4) / cutout!.mmPerPx),
    );
    expect(inside[0]).toBeGreaterThan(150);
    expect(inside[3]).toBeGreaterThan(200);

    const outside = pixelAt(cutout!, 0, 0);
    const originWorld = {
      x: cutout!.originX,
      y: cutout!.originY,
    };
    const outsideTheSquare =
      originWorld.x < 2 - 0.25 || originWorld.y > 6 + 0.25;
    if (outsideTheSquare) {
      expect(outside[3]).toBe(0);
    }
  });

  it("samples the photo through the paper homography", () => {
    const source = splitImage(8, 8);
    const cutout = warpToolCutout({
      source,
      imageToWorld: [2, 0, 0, 0, 2, 0, 0, 0, 1],
      outlines: [
        {
          id: "left",
          points: [
            { x: 2, y: 2 },
            { x: 6, y: 2 },
            { x: 6, y: 10 },
            { x: 2, y: 10 },
          ],
        },
      ],
      pxPerMm: 1,
    });
    expect(cutout).not.toBeNull();
    const cx = Math.round((4 - cutout!.originX) / cutout!.mmPerPx);
    const cy = Math.round((cutout!.originY - 6) / cutout!.mmPerPx);
    const [r, g, b, a] = pixelAt(cutout!, cx, cy);
    expect(a).toBeGreaterThan(200);
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
  });

  it("punches holes out of the cutout", () => {
    const source = solidImage(10, 10, [10, 180, 80]);
    const cutout = warpToolCutout({
      source,
      imageToWorld: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      outlines: [
        {
          id: "ring",
          points: [
            { x: 1, y: 1 },
            { x: 9, y: 1 },
            { x: 9, y: 9 },
            { x: 1, y: 9 },
          ],
          holes: [
            [
              { x: 4, y: 4 },
              { x: 6, y: 4 },
              { x: 6, y: 6 },
              { x: 4, y: 6 },
            ],
          ],
        },
      ],
      pxPerMm: 1,
    });
    expect(cutout).not.toBeNull();
    const holeX = Math.round((5 - cutout!.originX) / cutout!.mmPerPx);
    const holeY = Math.round((cutout!.originY - 5) / cutout!.mmPerPx);
    expect(pixelAt(cutout!, holeX, holeY)[3]).toBe(0);
    const rimX = Math.round((2 - cutout!.originX) / cutout!.mmPerPx);
    const rimY = Math.round((cutout!.originY - 2) / cutout!.mmPerPx);
    expect(pixelAt(cutout!, rimX, rimY)[3]).toBeGreaterThan(200);
  });
});

describe("cutoutDrawTransform", () => {
  it("maps bitmap pixels through the layout transform into canvas space", () => {
    const transform = cutoutDrawTransform(
      { originX: 20, originY: 50, mmPerPx: 2 },
      identityTransform2D(),
      (p: Vec2) => ({ x: p.x * 3, y: 100 - p.y * 3 }),
    );
    expect(transform.e).toBeCloseTo(60);
    expect(transform.f).toBeCloseTo(-50);
    expect(transform.a).toBeCloseTo(6);
    expect(transform.b).toBeCloseTo(0);
    expect(transform.c).toBeCloseTo(0);
    expect(transform.d).toBeCloseTo(6);
  });

  it("rotates with the placed tool", () => {
    const xf = {
      ...identityTransform2D(),
      rotationDeg: 90,
      translation: { x: 5, y: 7 },
    };
    const world00 = applyTransform2D({ x: 20, y: 50 }, xf);
    const world10 = applyTransform2D({ x: 22, y: 50 }, xf);
    const toCanvas = (p: Vec2) => p;
    const transform = cutoutDrawTransform(
      { originX: 20, originY: 50, mmPerPx: 2 },
      xf,
      toCanvas,
    );
    expect(transform.e).toBeCloseTo(world00.x);
    expect(transform.f).toBeCloseTo(world00.y);
    expect(transform.a).toBeCloseTo(world10.x - world00.x);
    expect(transform.b).toBeCloseTo(world10.y - world00.y);
  });
});
