import { describe, expect, it } from "vitest";
import {
  baseplateOuterSizeMm,
  baseplateSizeMm,
  buildBinShellFeature,
  cellCenterMm,
  clampFloorThicknessMm,
  clampGridSizeMm,
  BUILD_PLATE_CUSTOM_ID,
  matchBuildPlatePreset,
  clampPeanutExtraCount,
  peanutStripBatchSizes,
  peanutStripSizeMm,
  peanutWaistWidthMm,
  peanutMaleCenterSpacingMm,
  peanutMaleLobeRadiusMm,
  peanutMaleWaistWidthMm,
  peanutSlotLobeRadiusMm,
  peanutSlotsForSegment,
  peanutRimPadBounds,
  peanutSlotHasInteriorBacking,
  PEANUT,
  clampUnitCount,
  clampWallThicknessMm,
  defaultBinLabelSide,
  defaultBinScoopSide,
  floorThicknessForBinStyle,
  footprintMm,
  heightMm,
  labelPrintedSlotCornerRadiusMm,
  printedLabelPlateSizeMm,
  socketTaperWidthMm,
  socketVerticalMm,
  DRAWER_EDGE_CLEARANCE_MM,
  spacersFromBias,
  spacersFromSideBias,
  endShareFromSpacers,
  unitsFromDrawerMm,
} from "./index.js";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";

describe("gridfinity math", () => {
  it("computes bin footprint with clearance", () => {
    expect(footprintMm(2, 1)).toEqual({ widthMm: 83.5, depthMm: 41.5 });
  });

  it("defaults labels and scoops to opposite short compartment sides", () => {
    expect(defaultBinLabelSide(2, 1)).toBe("east");
    expect(defaultBinScoopSide(2, 1)).toBe("west");
    expect(defaultBinLabelSide(1, 2)).toBe("south");
    expect(defaultBinScoopSide(1, 2)).toBe("north");
    expect(defaultBinLabelSide(2, 2)).toBe("south");
    expect(defaultBinScoopSide(2, 2)).toBe("north");
    // 2×1 bin with 2 columns → ~1×1 cells → south/north
    expect(defaultBinLabelSide(2, 1, 2, 1)).toBe("south");
    expect(defaultBinScoopSide(2, 1, 2, 1)).toBe("north");
    // 2×2 bin with 2 rows only → ~2×1 cells → east/west
    expect(defaultBinLabelSide(2, 2, 1, 2)).toBe("east");
    expect(defaultBinScoopSide(2, 2, 1, 2)).toBe("west");
  });

  it("computes baseplate size without bin clearance", () => {
    expect(baseplateSizeMm(2, 3)).toEqual({ widthMm: 84, depthMm: 126 });
  });

  it("computes lite outer size with socket height only", () => {
    expect(baseplateOuterSizeMm(3, 2)).toEqual({
      widthMm: 126,
      depthMm: 84,
      heightMm: 4.65,
    });
  });

  it("matches Gridfinity socket profile derived lengths", () => {
    expect(socketTaperWidthMm()).toBeCloseTo(2.85);
    expect(socketVerticalMm()).toBeCloseTo(1.8);
  });

  it("keeps printed label slot corners at 1.2 mm unless the pocket is small", () => {
    expect(labelPrintedSlotCornerRadiusMm(36, 9.4)).toBe(1.2);
    expect(labelPrintedSlotCornerRadiusMm(8, 4)).toBe(1.2);
    expect(labelPrintedSlotCornerRadiusMm(2, 2)).toBeCloseTo(0.95);
  });

  it("sizes printed label plates from units, dividers, and custom length", () => {
    const oneUnit = printedLabelPlateSizeMm({ unitsAlong: 1 });
    expect(oneUnit.depthMm).toBeCloseTo(11 - 1.6, 5);
    expect(oneUnit.alongMm).toBeCloseTo(oneUnit.ledgeAlongMm - 1.2, 5);
    expect(oneUnit.thicknessMm).toBe(1.2);
    expect(oneUnit.cornerRadiusMm).toBe(1.2);

    const twoUnit = printedLabelPlateSizeMm({ unitsAlong: 2 });
    expect(twoUnit.alongMm).toBeGreaterThan(oneUnit.alongMm);

    const divided = printedLabelPlateSizeMm({
      unitsAlong: 2,
      compartmentsAlong: 2,
    });
    expect(divided.alongMm).toBeLessThan(twoUnit.alongMm);
    expect(divided.alongMm).toBeGreaterThan(15);

    const custom = printedLabelPlateSizeMm({
      unitsAlong: 2,
      labelLengthMm: 20,
    });
    expect(custom.ledgeAlongMm).toBe(20);
    expect(custom.alongMm).toBeCloseTo(20 - 1.2, 5);
  });

  it("scales with custom grid pitch", () => {
    const profile = { ...DEFAULT_GRIDFINITY_PROFILE, gridSizeMm: 40 };
    expect(baseplateSizeMm(2, 1, profile)).toEqual({
      widthMm: 80,
      depthMm: 40,
    });
    expect(cellCenterMm(0, 0, profile)).toEqual({ x: 20, y: 20 });
    expect(cellCenterMm(1, 0, profile)).toEqual({ x: 60, y: 20 });
  });

  it("places cell centers on a 42 mm pitch", () => {
    expect(cellCenterMm(0, 0)).toEqual({ x: 21, y: 21 });
    expect(cellCenterMm(2, 1)).toEqual({ x: 105, y: 63 });
  });

  it("computes height from units", () => {
    expect(heightMm(6)).toBe(42);
    expect(heightMm(3.7)).toBeCloseTo(25.9);
  });

  it("clamps generator inputs", () => {
    expect(clampGridSizeMm(42)).toBe(42);
    expect(clampGridSizeMm(0)).toBe(42);
    expect(clampUnitCount(3.7)).toBe(4);
    expect(clampUnitCount(0)).toBe(1);
    expect(clampUnitCount(99)).toBe(50);
    expect(clampPeanutExtraCount(-1)).toBe(0);
    expect(clampPeanutExtraCount(3.7)).toBe(4);
    expect(clampPeanutExtraCount(99)).toBe(99);
    expect(clampPeanutExtraCount(200)).toBe(200);
    expect(clampPeanutExtraCount(201)).toBe(200);
  });

  it("breaks peanut rafts into strips of 10", () => {
    expect(peanutStripBatchSizes(0)).toEqual([]);
    expect(peanutStripBatchSizes(10)).toEqual([10]);
    expect(peanutStripBatchSizes(11)).toEqual([10, 1]);
    expect(peanutStripBatchSizes(23)).toEqual([10, 10, 3]);
  });

  it("prints male peanuts at 98% of the V3 slot", () => {
    const slotLobe = 2 * peanutSlotLobeRadiusMm();
    const maleLobe = 2 * peanutMaleLobeRadiusMm();
    const opening = peanutWaistWidthMm(peanutSlotLobeRadiusMm());
    const tipIn =
      PEANUT.centerSpacingMm / 2 + peanutSlotLobeRadiusMm();
    expect(PEANUT.maleScale).toBeCloseTo(0.98, 5);
    expect(PEANUT.lobeRadiusMm).toBeCloseTo(1.48, 5);
    expect(PEANUT.centerSpacingMm).toBeCloseTo(3, 5);
    expect(PEANUT.clearanceMm).toBeCloseTo(0.04, 5);
    expect(peanutMaleLobeRadiusMm()).toBeCloseTo(1.48 * 0.98, 5);
    expect(peanutMaleCenterSpacingMm()).toBeCloseTo(3 * 0.98, 5);
    expect(peanutMaleWaistWidthMm()).toBeCloseTo(2 * 0.98, 5);
    expect(opening).toBeCloseTo(2.08, 5);
    expect(maleLobe).toBeCloseTo(2.96 * 0.98, 5);
    expect(maleLobe).toBeLessThan(slotLobe);
    expect(opening).toBeLessThan(maleLobe);
    expect(tipIn).toBeCloseTo(3.02, 5);
    const south = peanutSlotsForSegment(3, 2).find((s) => s.edge === "south");
    expect(south).toBeDefined();
    expect(peanutSlotHasInteriorBacking(south!, 3, 2)).toBe(true);
    const mid = peanutSlotsForSegment(1, 1).find((s) => s.edge === "south");
    expect(mid).toBeDefined();
    expect(peanutSlotHasInteriorBacking(mid!, 1, 1)).toBe(false);
    const pad = peanutRimPadBounds(mid!);
    expect(pad.minY).toBeGreaterThan(mid!.y);
    expect(pad.maxY - pad.minY).toBeCloseTo(PEANUT.rimPadMm);
  });

  it("sizes a snap sprue with mouse ears outside the peanut footprints", () => {
    const one = peanutStripSizeMm(1);
    const ten = peanutStripSizeMm(10);
    expect(one.depthMm).toBe(
      peanutMaleLobeRadiusMm() * 2 +
        PEANUT.sprueNubLengthMm +
        PEANUT.sprueEarMm,
    );
    expect(ten.depthMm).toBe(one.depthMm);
    expect(ten.widthMm).toBeGreaterThan(one.widthMm * 2);
    expect(ten.widthMm).toBeLessThan(120);
  });

  it("matches common printer beds including the H2S and CORE One", () => {
    expect(matchBuildPlatePreset(340, 320)).toBe("bambu-h2s");
    expect(matchBuildPlatePreset(256, 256)).toBe("bambu-x1c");
    expect(matchBuildPlatePreset(250, 210)).toBe("prusa-mk4");
    expect(matchBuildPlatePreset(250, 220)).toBe("prusa-core-one");
    expect(matchBuildPlatePreset(300, 300)).toBe("prusa-core-one-l");
    expect(matchBuildPlatePreset(360, 360)).toBe("prusa-xl");
    expect(matchBuildPlatePreset(220, 220)).toBe(BUILD_PLATE_CUSTOM_ID);
  });

  it("fits whole grid units into a drawer with edge clearance", () => {
    expect(unitsFromDrawerMm(250, 180, 42)).toEqual({
      unitsX: 5,
      unitsY: 4,
      usedWidthMm: 210,
      usedDepthMm: 168,
      spacerBudgetWidthMm: 37,
      spacerBudgetDepthMm: 9,
      leftoverWidthMm: 40,
      leftoverDepthMm: 12,
    });
  });

  it("fills a 25.1875 in drawer exactly when edge clearance is zero", () => {
    const drawerMm = 25.1875 * 25.4;
    const fit = unitsFromDrawerMm(drawerMm, drawerMm, 42, 0);
    expect(fit.unitsX).toBe(15);
    expect(fit.unitsY).toBe(15);
    expect(fit.usedWidthMm).toBe(630);
    expect(fit.spacerBudgetWidthMm).toBeCloseTo(9.7625, 4);
    expect(fit.spacerBudgetDepthMm).toBeCloseTo(9.7625, 4);
    expect(fit.usedWidthMm + fit.spacerBudgetWidthMm).toBeCloseTo(drawerMm, 4);
    expect(fit.usedDepthMm + fit.spacerBudgetDepthMm).toBeCloseTo(drawerMm, 4);
  });

  it("undersizes a 25.1875 in drawer by 1.5 mm on each side", () => {
    const drawerMm = 25.1875 * 25.4;
    const fit = unitsFromDrawerMm(drawerMm, drawerMm, 42);
    expect(fit.unitsX).toBe(15);
    expect(fit.unitsY).toBe(15);
    expect(fit.spacerBudgetWidthMm).toBeCloseTo(6.7625, 4);
    expect(fit.spacerBudgetDepthMm).toBeCloseTo(6.7625, 4);
    expect(fit.usedWidthMm + fit.spacerBudgetWidthMm).toBeCloseTo(
      drawerMm - 2 * DRAWER_EDGE_CLEARANCE_MM,
      4,
    );
    expect(fit.usedDepthMm + fit.spacerBudgetDepthMm).toBeCloseTo(
      drawerMm - 2 * DRAWER_EDGE_CLEARANCE_MM,
      4,
    );
  });

  it("splits spacer budget by bias", () => {
    expect(spacersFromBias(10, 0)).toEqual({ startMm: 0, endMm: 10 });
    expect(spacersFromBias(10, 1)).toEqual({ startMm: 10, endMm: 0 });
    expect(spacersFromBias(10, 0.5)).toEqual({ startMm: 5, endMm: 5 });
  });

  it("splits leftover toward the end side for a left-to-right slider", () => {
    expect(spacersFromSideBias(10, 0)).toEqual({ startMm: 10, endMm: 0 });
    expect(spacersFromSideBias(10, 1)).toEqual({ startMm: 0, endMm: 10 });
    expect(spacersFromSideBias(10, 0.5)).toEqual({ startMm: 5, endMm: 5 });
    expect(spacersFromSideBias(10, 0.25)).toEqual({ startMm: 7.5, endMm: 2.5 });
    expect(endShareFromSpacers(7.5, 2.5)).toBe(0.25);
    expect(endShareFromSpacers(0, 0)).toBe(0.5);
  });

  it("expands outer size with edge spacers", () => {
    expect(
      baseplateOuterSizeMm(3, 2, DEFAULT_GRIDFINITY_PROFILE, {
        westMm: 2,
        eastMm: 4,
        southMm: 1,
        northMm: 3,
      }),
    ).toEqual({
      widthMm: 132,
      depthMm: 88,
      heightMm: 4.65,
    });
  });

  it("grows height when magnet pads are enabled", () => {
    expect(
      baseplateOuterSizeMm(1, 1, DEFAULT_GRIDFINITY_PROFILE, undefined, {
        magnets: true,
      }),
    ).toEqual({
      widthMm: 42,
      depthMm: 42,
      heightMm:
        4.65 +
        DEFAULT_GRIDFINITY_PROFILE.magnetDepthMm +
        0.6,
    });
  });
});

describe("feature builders", () => {
  it("builds a parametric bin shell feature", () => {
    const feature = buildBinShellFeature({
      unitsX: 2,
      unitsY: 2,
      heightUnits: 6,
      id: "bin-1",
    });
    expect(feature).toMatchObject({
      id: "bin-1",
      kind: "binShell",
      unitsX: 2,
      unitsY: 2,
      heightUnits: 6,
      lipDesign: "default",
      screws: false,
      labelSlot: false,
      labelStyle: "tape12",
      labelLengthMm: 0,
      frontSide: "south",
      fingerScoop: false,
      fingerScoopSide: "north",
      fingerScoopLengthMm: 0,
      fingerScoopOffsetMm: 0,
      fingerScoopRadiusMm: 12,
      binStyle: "normal",
      interiorWallThicknessMm: 0.8,
      compartmentsX: 1,
      compartmentsY: 1,
      wallThicknessMm: 1.2,
    });
    const filled = buildBinShellFeature({
      unitsX: 1,
      unitsY: 1,
      heightUnits: 3,
      binStyle: "filled",
    });
    expect(filled.kind).toBe("binShell");
    if (filled.kind === "binShell") {
      expect(filled.binStyle).toBe("filled");
    }
  });

  it("defaults label/scoop sides to the short compartment axis", () => {
    const wide = buildBinShellFeature({
      unitsX: 3,
      unitsY: 1,
      heightUnits: 6,
    });
    expect(wide).toMatchObject({
      frontSide: "east",
      fingerScoopSide: "west",
    });
    const deep = buildBinShellFeature({
      unitsX: 1,
      unitsY: 3,
      heightUnits: 6,
    });
    expect(deep).toMatchObject({
      frontSide: "south",
      fingerScoopSide: "north",
    });
    const dividedWide = buildBinShellFeature({
      unitsX: 3,
      unitsY: 1,
      heightUnits: 6,
      compartmentsX: 3,
      compartmentsY: 1,
    });
    expect(dividedWide).toMatchObject({
      frontSide: "south",
      fingerScoopSide: "north",
    });
  });
});

describe("bin clamps", () => {
  it("limits wall thickness so the interior stays open", () => {
    expect(clampWallThicknessMm(0, 1, 1)).toBeGreaterThanOrEqual(0.8);
    expect(clampWallThicknessMm(40, 1, 1)).toBeLessThan(20);
  });

  it("limits floor thickness for the chosen height", () => {
    expect(clampFloorThicknessMm(0, 6)).toBeGreaterThanOrEqual(0.6);
    expect(clampFloorThicknessMm(100, 2, { lipDesign: "default" })).toBeLessThan(
      10,
    );
  });

  it("derives a taller rib floor for lightweight bins so top scoops can recess", () => {
    const normal = floorThicknessForBinStyle("normal", 1.2);
    const lite = floorThicknessForBinStyle("lightweight", 1.2);
    expect(lite).toBeGreaterThan(normal);
  });
});
