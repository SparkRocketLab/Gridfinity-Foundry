import { describe, expect, it } from "vitest";
import { printedLabelPlateSizeMm } from "@gridfinity-studio/gridfinity";
import {
  buildLabelPlateMesh,
  ensureLabelPlateFont,
} from "./buildLabelPlateMesh.js";

describe("buildLabelPlateMesh", () => {
  it("builds a non-empty mesh for a title-only plate", async () => {
    await ensureLabelPlateFont();
    const size = printedLabelPlateSizeMm({ unitsAlong: 1 });
    const mesh = buildLabelPlateMesh({
      title: "M3 × 20",
      alongMm: size.alongMm,
      depthMm: size.depthMm,
      thicknessMm: size.thicknessMm,
      cornerRadiusMm: size.cornerRadiusMm,
    });
    expect(mesh.positions.length).toBeGreaterThan(36);
    expect(mesh.indices.length).toBeGreaterThan(36);
    expect(mesh.indices.length % 3).toBe(0);
  });
});
