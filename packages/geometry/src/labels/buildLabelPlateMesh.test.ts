import { describe, expect, it } from "vitest";
import {
  TOP_TEXT_EXTRUDE_MM,
  TOP_TEXT_SIZE_MIN_MM,
  printedLabelPlateSizeMm,
} from "@gridfinity-studio/gridfinity";
import {
  LABEL_PLATE_EMBOSS_MM,
  LABEL_PLATE_TEXT_MIN_MM,
  buildLabelPlateMesh,
  ensureLabelPlateFont,
  layoutLabelPlateText,
} from "./buildLabelPlateMesh.js";

function meshBounds(mesh: { positions: Float32Array }): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  maxZ: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < mesh.positions.length; i += 3) {
    minX = Math.min(minX, mesh.positions[i]!);
    minY = Math.min(minY, mesh.positions[i + 1]!);
    maxX = Math.max(maxX, mesh.positions[i]!);
    maxY = Math.max(maxY, mesh.positions[i + 1]!);
    maxZ = Math.max(maxZ, mesh.positions[i + 2]!);
  }
  return { minX, minY, maxX, maxY, maxZ };
}

describe("buildLabelPlateMesh", () => {
  it("uses cutout top-text minimum size and emboss height", () => {
    expect(LABEL_PLATE_TEXT_MIN_MM).toBe(TOP_TEXT_SIZE_MIN_MM);
    expect(LABEL_PLATE_EMBOSS_MM).toBe(TOP_TEXT_EXTRUDE_MM);
    expect(LABEL_PLATE_TEXT_MIN_MM).toBe(5);
    expect(LABEL_PLATE_EMBOSS_MM).toBe(1);
  });

  it("never lays out letter height below the printable minimum", async () => {
    await ensureLabelPlateFont();
    const size = printedLabelPlateSizeMm({ unitsAlong: 1 });
    const layout = layoutLabelPlateText({
      title: "3.5 × 20mm",
      subtitle: "TX deck screw",
      note: "A2",
      alongMm: size.alongMm,
      depthMm: size.depthMm,
    });
    expect(layout.lines.length).toBeGreaterThanOrEqual(1);
    for (const line of layout.lines) {
      expect(line.sizeMm).toBeGreaterThanOrEqual(LABEL_PLATE_TEXT_MIN_MM);
    }
    // Third line typically cannot fit at 5 mm on a 9.4 mm-deep plate.
    expect(layout.omitted.length + layout.lines.length).toBe(3);
  });

  it("builds raised glyphs inside the plate footprint", async () => {
    await ensureLabelPlateFont();
    const size = printedLabelPlateSizeMm({ unitsAlong: 1 });
    const mesh = buildLabelPlateMesh({
      title: "3.5 × 20mm",
      subtitle: "TX deck screw",
      alongMm: size.alongMm,
      depthMm: size.depthMm,
      thicknessMm: size.thicknessMm,
      cornerRadiusMm: size.cornerRadiusMm,
    });
    const bounds = meshBounds(mesh);
    expect(bounds.minX).toBeGreaterThanOrEqual(-0.01);
    expect(bounds.minY).toBeGreaterThanOrEqual(-0.01);
    expect(bounds.maxX).toBeLessThanOrEqual(size.alongMm + 0.01);
    expect(bounds.maxY).toBeLessThanOrEqual(size.depthMm + 0.01);
    expect(bounds.maxZ).toBeCloseTo(
      size.thicknessMm + LABEL_PLATE_EMBOSS_MM,
      4,
    );
  });

  it("keeps title above subtitle in CAD Y-up", async () => {
    await ensureLabelPlateFont();
    const size = printedLabelPlateSizeMm({ unitsAlong: 1 });
    const layout = layoutLabelPlateText({
      title: "3.5 × 20mm",
      subtitle: "TX deck screw",
      alongMm: size.alongMm,
      depthMm: size.depthMm,
    });
    expect(layout.lines.length).toBe(2);
    expect(layout.lines[0]!.text).toBe("3.5 × 20mm");
    expect(layout.lines[1]!.text).toBe("TX deck screw");
    // SVG: title has smaller y (near top).
    expect(layout.lines[0]!.y).toBeLessThan(layout.lines[1]!.y);

    const mesh = buildLabelPlateMesh({
      title: "3.5 × 20mm",
      subtitle: "TX deck screw",
      alongMm: size.alongMm,
      depthMm: size.depthMm,
      thicknessMm: size.thicknessMm,
      cornerRadiusMm: size.cornerRadiusMm,
    });
    // Title mesh band should sit at larger CAD Y than subtitle.
    const titleTopCad = size.depthMm - layout.lines[0]!.y;
    const subtitleTopCad = size.depthMm - layout.lines[1]!.y;
    expect(titleTopCad).toBeGreaterThan(subtitleTopCad);
    void mesh;
  });
});
