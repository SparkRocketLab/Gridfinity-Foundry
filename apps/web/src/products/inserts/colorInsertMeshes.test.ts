import { describe, expect, it } from "vitest";
import type { MeshPreview } from "@gridfinity-studio/geometry";
import { darkenHex } from "../../geometry/meshColors.js";
import { colorInsertMeshes } from "./colorInsertMeshes.js";

function triangleMesh(
  points: Array<[number, number, number]>,
  normal: [number, number, number],
  role: MeshPreview["role"] = "insert",
): MeshPreview {
  const positions = new Float32Array(points.flat());
  const normals = new Float32Array([
    ...normal,
    ...normal,
    ...normal,
  ]);
  return { positions, normals, role, id: "insert", label: "insert" };
}

describe("colorInsertMeshes", () => {
  it("colors flat upward pocket floors and leaves curved notch faces on the bin", () => {
    const top = triangleMesh(
      [
        [0, 0, 20],
        [10, 0, 20],
        [0, 10, 20],
      ],
      [0, 0, 1],
    );
    const floor = triangleMesh(
      [
        [1, 1, 5],
        [9, 1, 5],
        [1, 9, 5],
      ],
      [0, 0, 1],
    );
    const notchTrough = triangleMesh(
      [
        [2, 2, 7],
        [8, 2, 7],
        [2, 4, 9],
      ],
      [0, -0.4, 0.9],
    );
    const wall = triangleMesh(
      [
        [0, 0, 5],
        [0, 0, 20],
        [0, 10, 20],
      ],
      [1, 0, 0],
    );
    const combined: MeshPreview = {
      id: "insert",
      label: "insert",
      role: "insert",
      positions: new Float32Array([
        ...top.positions,
        ...floor.positions,
        ...notchTrough.positions,
        ...wall.positions,
      ]),
      normals: new Float32Array([
        ...top.normals!,
        ...floor.normals!,
        ...notchTrough.normals!,
        ...wall.normals!,
      ]),
    };

    const colored = colorInsertMeshes([combined], {
      binColor: "#a3a3a3",
      insertColor: "#ffffff",
    });
    expect(colored).toHaveLength(2);
    const bins = colored.filter((m) => m.color === "#a3a3a3");
    const inserts = colored.filter((m) => m.color === "#ffffff");
    expect(bins).toHaveLength(1);
    expect(inserts).toHaveLength(1);
    expect(bins[0]!.positions.length / 9).toBe(3);
    expect(inserts[0]!.positions.length / 9).toBe(1);
  });

  it("leaves non-insert meshes as a single bin-colored part", () => {
    const peanut = triangleMesh(
      [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
      ],
      [0, 0, 1],
      "peanut",
    );
    const colored = colorInsertMeshes([peanut], {
      binColor: "#a3a3a3",
      insertColor: "#ffffff",
    });
    expect(colored).toHaveLength(1);
    expect(colored[0]!.color).toBe("#a3a3a3");
    expect(colored[0]!.role).toBe("peanut");
  });
});

describe("darkenHex", () => {
  it("darkens a hex color toward black", () => {
    expect(darkenHex("#ffffff", 0.5)).toBe("#808080");
    expect(darkenHex("#a3a3a3", 0.55).toLowerCase()).toBe("#5a5a5a");
    expect(darkenHex("#abc", 1)).toBe("#aabbcc");
  });
});
