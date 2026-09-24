import { describe, expect, it } from "vitest";
import {
  buildVoxelSolidFromMesh,
  extractOuterShellMeshData,
  floodFillSolidFromSurface,
} from "./solidifyMesh.js";

describe("solidifyMesh flood fill", () => {
  it("fills an enclosed hollow core", () => {
    // 5×5×5 grid with a shell: surface on outer layer, hollow inside.
    const nx = 7;
    const ny = 7;
    const nz = 7;
    const surface = new Uint8Array(nx * ny * nz);
    for (let k = 1; k <= 5; k += 1) {
      for (let j = 1; j <= 5; j += 1) {
        for (let i = 1; i <= 5; i += 1) {
          const onShell =
            i === 1 || i === 5 || j === 1 || j === 5 || k === 1 || k === 5;
          if (onShell) {
            surface[i + j * nx + k * nx * ny] = 1;
          }
        }
      }
    }
    const solid = floodFillSolidFromSurface(surface, nx, ny, nz);
    // Center cell was hollow → now solid.
    expect(solid[3 + 3 * nx + 3 * nx * ny]).toBe(1);
    // Far corner outside shell stays empty.
    expect(solid[0]).toBe(0);
  });

  it("builds a solid voxel grid from a hollow box mesh", () => {
    // Unit cube outer (0..2) and inner cavity (0.5..1.5) as two box shells —
    // approximate with just outer box triangles; hollow is empty space inside
    // that exterior flood cannot reach once surface seals.
    const verts: number[] = [];
    const tris: number[] = [];
    const pushBox = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
      const base = verts.length / 3;
      const corners = [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y1, z0],
        [x0, y1, z0],
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
      ];
      for (const c of corners) {
        verts.push(c[0]!, c[1]!, c[2]!);
      }
      const faces = [
        [0, 1, 2, 3],
        [4, 7, 6, 5],
        [0, 4, 5, 1],
        [2, 6, 7, 3],
        [0, 3, 7, 4],
        [1, 5, 6, 2],
      ];
      for (const f of faces) {
        tris.push(base + f[0]!, base + f[1]!, base + f[2]!);
        tris.push(base + f[0]!, base + f[2]!, base + f[3]!);
      }
    };
    pushBox(0, 0, 0, 2, 2, 2);
    const grid = buildVoxelSolidFromMesh(verts, tris, { maxCells: 24 });
    expect(grid).not.toBeNull();
    const solidCount = grid!.solid.reduce((n, v) => n + v, 0);
    expect(solidCount).toBeGreaterThan(grid!.solid.length * 0.3);
  });

  it("extracts outward-facing triangles for an outer shell", () => {
    // Two concentric boxes: outer 0..2, inner 0.5..1.5 (inward normals toward center).
    const verts: number[] = [];
    const tris: number[] = [];
    const pushBox = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number,
      outward: boolean,
    ) => {
      const base = verts.length / 3;
      const corners = [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y1, z0],
        [x0, y1, z0],
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
      ];
      for (const c of corners) {
        verts.push(c[0]!, c[1]!, c[2]!);
      }
      const faces = [
        [0, 1, 2, 3],
        [4, 7, 6, 5],
        [0, 4, 5, 1],
        [2, 6, 7, 3],
        [0, 3, 7, 4],
        [1, 5, 6, 2],
      ];
      for (const f of faces) {
        if (outward) {
          tris.push(base + f[0]!, base + f[1]!, base + f[2]!);
          tris.push(base + f[0]!, base + f[2]!, base + f[3]!);
        } else {
          // Flip winding so normals point toward the AABB center (inner shell).
          tris.push(base + f[0]!, base + f[2]!, base + f[1]!);
          tris.push(base + f[0]!, base + f[3]!, base + f[2]!);
        }
      }
    };
    pushBox(0, 0, 0, 2, 2, 2, true);
    pushBox(0.5, 0.5, 0.5, 1.5, 1.5, 1.5, false);
    const outer = extractOuterShellMeshData(verts, tris);
    expect(outer).not.toBeNull();
    // Outer box alone is 12 tris; hollow had 24.
    expect(outer!.triVerts.length / 3).toBe(12);
  });
});
