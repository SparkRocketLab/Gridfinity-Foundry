import { describe, expect, it } from "vitest";
import { measureStlBounds } from "./measureStlBounds";

function binaryStl(triangles: Array<Array<[number, number, number]>>): ArrayBuffer {
  const buffer = new ArrayBuffer(84 + triangles.length * 50);
  const view = new DataView(buffer);
  view.setUint32(80, triangles.length, true);
  let offset = 84;
  for (const tri of triangles) {
    offset += 12; // normal zeros
    for (const [x, y, z] of tri) {
      view.setFloat32(offset, x, true);
      view.setFloat32(offset + 4, y, true);
      view.setFloat32(offset + 8, z, true);
      offset += 12;
    }
    offset += 2;
  }
  return buffer;
}

describe("measureStlBounds", () => {
  it("reads binary STL AABB", () => {
    const buffer = binaryStl([
      [
        [0, 0, 0],
        [10, 0, 0],
        [0, 4, 2],
      ],
    ]);
    const bounds = measureStlBounds(buffer);
    expect(bounds.sizeX).toBeCloseTo(10);
    expect(bounds.sizeY).toBeCloseTo(4);
    expect(bounds.sizeZ).toBeCloseTo(2);
  });

  it("reads ASCII STL AABB", () => {
    const ascii = `solid test
  facet normal 0 0 1
    outer loop
      vertex 1 2 3
      vertex 4 2 3
      vertex 1 5 7
    endloop
  endfacet
endsolid test
`;
    const buffer = new TextEncoder().encode(ascii).buffer;
    const bounds = measureStlBounds(buffer);
    expect(bounds.sizeX).toBeCloseTo(3);
    expect(bounds.sizeY).toBeCloseTo(3);
    expect(bounds.sizeZ).toBeCloseTo(4);
  });
});
