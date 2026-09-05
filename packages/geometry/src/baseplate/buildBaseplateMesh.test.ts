import { describe, expect, it } from "vitest";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import { createEmptyDocument } from "@gridfinity-studio/document";
import { buildBaseplateFeature } from "@gridfinity-studio/gridfinity";
import { buildBaseplateMesh, socketLevels } from "./buildBaseplateMesh.js";
import { evaluateDocumentMeshes } from "./kernel.js";

describe("socketLevels", () => {
  it("uses vertical walls to the bottom with no lower 45° taper", () => {
    const levels = socketLevels(5, 0.5);
    expect(levels).toHaveLength(4);

    expect(levels[0]).toMatchObject({ z: 0, insetMm: 2.15 });
    expect(levels[1]).toMatchObject({ insetMm: 2.15 });
    expect(levels[0]!.insetMm).toBe(levels[1]!.insetMm);
    expect(levels[levels.length - 1]).toMatchObject({ z: 5, insetMm: 0 });
  });
});

describe("buildBaseplateMesh", () => {
  it("builds a non-empty 1×1 mesh", () => {
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    expect(mesh.positions.length).toBeGreaterThan(0);
    expect(mesh.indices.length).toBeGreaterThan(0);
    expect(mesh.indices.length % 3).toBe(0);
  });

  it("builds a larger plate with more triangles", () => {
    const small = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const large = buildBaseplateMesh({
      columns: 3,
      rows: 2,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    expect(large.indices.length).toBeGreaterThan(small.indices.length);
  });

  it("is open-bottom (cell center is not covered at z=0)", () => {
    const mesh = buildBaseplateMesh({
      columns: 1,
      rows: 1,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const pitch = DEFAULT_GRIDFINITY_PROFILE.gridSizeMm;
    const cx = pitch / 2;
    const cy = pitch / 2;
    const pos = mesh.positions;
    const idx = mesh.indices;

    const contains = (
      ax: number,
      ay: number,
      bx: number,
      by: number,
      cx2: number,
      cy2: number,
      px: number,
      py: number,
    ): boolean => {
      const area = (bx - ax) * (cy2 - ay) - (cx2 - ax) * (by - ay);
      if (Math.abs(area) < 1e-9) {
        return false;
      }
      const s = ((ax - cx2) * (ay - py) - (ay - cy2) * (ax - px)) / -area;
      const t = ((bx - ax) * (ay - py) - (by - ay) * (ax - px)) / -area;
      return s > 0 && t > 0 && s + t < 1;
    };

    let coversCenter = false;
    for (let i = 0; i < idx.length; i += 3) {
      const ia = idx[i]! * 3;
      const ib = idx[i + 1]! * 3;
      const ic = idx[i + 2]! * 3;
      const z0 = pos[ia + 2]!;
      const z1 = pos[ib + 2]!;
      const z2 = pos[ic + 2]!;
      if (Math.abs(z0) > 0.05 || Math.abs(z1) > 0.05 || Math.abs(z2) > 0.05) {
        continue;
      }
      if (
        contains(
          pos[ia]!,
          pos[ia + 1]!,
          pos[ib]!,
          pos[ib + 1]!,
          pos[ic]!,
          pos[ic + 1]!,
          cx,
          cy,
        )
      ) {
        coversCenter = true;
        break;
      }
    }
    expect(coversCenter).toBe(false);
  });

  it("rounds the outer perimeter (no sharp corner vertices at 0,0)", () => {
    const mesh = buildBaseplateMesh({
      columns: 2,
      rows: 2,
      profile: DEFAULT_GRIDFINITY_PROFILE,
    });
    const pos = mesh.positions;
    let hasSharpCorner = false;
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i]!;
      const y = pos[i + 1]!;
      if (Math.hypot(x, y) < 0.05) {
        hasSharpCorner = true;
        break;
      }
    }
    expect(hasSharpCorner).toBe(false);
  });
});

describe("evaluateDocumentMeshes", () => {
  it("evaluates a document baseplate feature", () => {
    const doc = createEmptyDocument();
    doc.features.push(
      buildBaseplateFeature({ unitsX: 2, unitsY: 2, magnets: false }),
    );
    const result = evaluateDocumentMeshes(doc);
    expect(result.meshPreview).toHaveLength(1);
    expect(result.meshPreview[0]!.positions.length).toBeGreaterThan(0);
  });

  it("splits oversized plates across the build bed", () => {
    const doc = createEmptyDocument();
    doc.features.push(
      buildBaseplateFeature({
        unitsX: 10,
        unitsY: 8,
        splitToBuildPlate: true,
        buildPlateWidthMm: 220,
        buildPlateDepthMm: 220,
      }),
    );
    const result = evaluateDocumentMeshes(doc);
    expect(result.meshPreview).toHaveLength(4);
    expect(result.meshPreview.every((m) => m.role === "baseplate-segment")).toBe(
      true,
    );
  });

  it("keeps one mesh when split to build plate is off", () => {
    const doc = createEmptyDocument();
    doc.features.push(
      buildBaseplateFeature({
        unitsX: 10,
        unitsY: 8,
        splitToBuildPlate: false,
        buildPlateWidthMm: 220,
        buildPlateDepthMm: 220,
      }),
    );
    const result = evaluateDocumentMeshes(doc);
    expect(result.meshPreview).toHaveLength(1);
  });
});
