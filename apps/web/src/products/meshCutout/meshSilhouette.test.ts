import { describe, expect, it } from "vitest";
import {
  centerPolygon,
  convexHull2d,
  projectVertex,
  silhouetteFromTriangles,
  silhouetteOrFootprint,
} from "./meshSilhouette";

describe("meshSilhouette", () => {
  it("projects principal faces", () => {
    const p = { x: 1, y: 2, z: 3 };
    expect(projectVertex(p, "bottom")).toEqual({ x: 1, y: 2 });
    expect(projectVertex(p, "top")).toEqual({ x: 1, y: -2 });
    expect(projectVertex(p, "front")).toEqual({ x: 1, y: 3 });
    expect(projectVertex(p, "back")).toEqual({ x: -1, y: 3 });
    expect(projectVertex(p, "left")).toEqual({ x: 2, y: 3 });
    expect(projectVertex(p, "right")).toEqual({ x: -2, y: 3 });
  });

  it("traces a concave L silhouette with many points", () => {
    // Two rectangles forming an L in XY (extruded as flat triangles).
    const tris: number[] = [];
    const pushQuad = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
    ) => {
      // Two triangles on z=0
      tris.push(x0, y0, 0, x1, y0, 0, x1, y1, 0);
      tris.push(x0, y0, 0, x1, y1, 0, x0, y1, 0);
    };
    pushQuad(0, 0, 10, 3); // base
    pushQuad(0, 0, 3, 10); // stem
    const outline = silhouetteFromTriangles(
      new Float32Array(tris),
      "bottom",
      320,
    );
    // L outer ring has 6 corners; keep more detail than a 4-point AABB.
    expect(outline.length).toBeGreaterThanOrEqual(6);
    // Inner corner of L should stay (not convex hull of 4 points).
    const xs = outline.map((p) => p.x);
    const ys = outline.map((p) => p.y);
    expect(Math.min(...xs)).toBeLessThan(-2);
    expect(Math.max(...xs)).toBeGreaterThan(2);
    expect(Math.min(...ys)).toBeLessThan(-2);
    expect(Math.max(...ys)).toBeGreaterThan(2);
  });

  it("prefers triangle silhouette over vertex hull", () => {
    const verts = [
      { x: 0, y: 0, z: 0 },
      { x: 10, y: 0, z: 0 },
      { x: 10, y: 3, z: 0 },
      { x: 3, y: 3, z: 0 },
      { x: 3, y: 10, z: 0 },
      { x: 0, y: 10, z: 0 },
    ];
    const tris = new Float32Array([
      0, 0, 0, 10, 0, 0, 10, 3, 0, 0, 0, 0, 10, 3, 0, 0, 3, 0, 0, 0, 0, 3, 0,
      0, 3, 10, 0, 0, 0, 0, 3, 10, 0, 0, 10, 0,
    ]);
    const outline = silhouetteOrFootprint(
      verts,
      "bottom",
      { sizeX: 10, sizeY: 10, sizeZ: 1 },
      tris,
    );
    expect(outline.length).toBeGreaterThan(6);
  });

  it("centers a polygon about origin", () => {
    expect(
      centerPolygon(
        convexHull2d([
          { x: 0, y: 0 },
          { x: 2, y: 0 },
          { x: 2, y: 2 },
          { x: 0, y: 2 },
        ]),
      ),
    ).toEqual([
      { x: -1, y: -1 },
      { x: 1, y: -1 },
      { x: 1, y: 1 },
      { x: -1, y: 1 },
    ]);
  });
});
