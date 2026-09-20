import { describe, expect, it } from "vitest";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import { GRIDFINITY, printedLabelPlateSizeMm } from "@gridfinity-studio/gridfinity";
import {
  binFloorStack,
  fingerScoopSpecs,
  labelLedgeSpecs,
  lightweightScoopSpecs,
} from "./openBinCavity.js";

describe("lightweightScoopSpecs", () => {
  it("chamfers scoops inward so rib tops stay thicker than the floor opening", () => {
    const params = {
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true as const,
      wallThicknessMm: 1.2,
      pocketOffsetMm: 3.6,
      binStyle: "lightweight" as const,
      lipDesign: "none" as const,
      pockets: [],
    };
    const stack = binFloorStack(params);
    const scoops = lightweightScoopSpecs(params, stack);
    expect(scoops.length).toBe(2);
    for (const scoop of scoops) {
      expect(scoop.ribZ).toBeGreaterThan(scoop.scoopZ + 1);
      const topSpan =
        Math.max(...scoop.topPoints.map((p) => p.x)) -
        Math.min(...scoop.topPoints.map((p) => p.x));
      const bottomSpan =
        Math.max(...scoop.bottomPoints.map((p) => p.x)) -
        Math.min(...scoop.bottomPoints.map((p) => p.x));
      expect(topSpan).toBeGreaterThan(
        bottomSpan + GRIDFINITY.binLiteRibChamferMm,
      );
      expect(scoop.topRing.length).toBe(scoop.bottomRing.length);
    }
  });
});

describe("labelLedgeSpecs", () => {
  it("spans the full compartment side by default", () => {
    const params = {
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true as const,
      wallThicknessMm: 1.2,
      pocketOffsetMm: 1.2,
      compartmentsX: 2,
      compartmentsY: 1,
      labelSlot: true,
      labelStyle: "tape12" as const,
      labelLengthMm: 0,
      frontSide: "south" as const,
      lipDesign: "default" as const,
      pockets: [],
    };
    const stack = binFloorStack(params);
    const ledges = labelLedgeSpecs(params, stack);
    expect(ledges).toHaveLength(2);
    for (const ledge of ledges) {
      expect(ledge.side).toBe("south");
      const cellAlong = (stack.widthMm - 2 * stack.wallThicknessMm -
        (stack.compartmentsX - 1) * stack.interiorWallThicknessMm) /
        stack.compartmentsX;
      expect(ledge.along1 - ledge.along0).toBeCloseTo(cellAlong, 5);
      expect(ledge.tipPos - ledge.wallPos).toBeCloseTo(
        GRIDFINITY.labelTape12DepthMm,
        5,
      );
    }
  });

  it("centers a custom along-wall length when requested", () => {
    const params = {
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true as const,
      wallThicknessMm: 1.2,
      pocketOffsetMm: 1.2,
      labelSlot: true,
      labelStyle: "tape12" as const,
      labelLengthMm: 20,
      frontSide: "south" as const,
      lipDesign: "none" as const,
      pockets: [],
    };
    const stack = binFloorStack(params);
    const [ledge] = labelLedgeSpecs(params, stack);
    expect(ledge).toBeDefined();
    expect(ledge!.along1 - ledge!.along0).toBeCloseTo(20, 5);
    const mid = (ledge!.along0 + ledge!.along1) / 2;
    expect(mid).toBeCloseTo(stack.widthMm / 2, 5);
  });

  it("keeps every wall's tab inside the cavity footprint", () => {
    for (const side of ["south", "north", "east", "west"] as const) {
      const params = {
        unitsX: 2,
        unitsY: 2,
        heightUnits: 6,
        profile: DEFAULT_GRIDFINITY_PROFILE,
        magnets: false,
        tray: true as const,
        wallThicknessMm: 1.2,
        pocketOffsetMm: 1.2,
        labelSlot: true,
        labelStyle: "tape12" as const,
        frontSide: side,
        lipDesign: "none" as const,
        pockets: [],
      };
      const stack = binFloorStack(params);
      const [ledge] = labelLedgeSpecs(params, stack);
      expect(ledge).toBeDefined();
      const wall = stack.wallThicknessMm;
      if (side === "south" || side === "north") {
        expect(ledge!.along0).toBeGreaterThanOrEqual(wall - 0.01);
        expect(ledge!.along1).toBeLessThanOrEqual(stack.widthMm - wall + 0.01);
        expect(Math.min(ledge!.wallPos, ledge!.tipPos)).toBeGreaterThanOrEqual(
          wall - 0.01,
        );
        expect(Math.max(ledge!.wallPos, ledge!.tipPos)).toBeLessThanOrEqual(
          stack.depthMm - wall + 0.01,
        );
      } else {
        expect(ledge!.along0).toBeGreaterThanOrEqual(wall - 0.01);
        expect(ledge!.along1).toBeLessThanOrEqual(stack.depthMm - wall + 0.01);
        expect(Math.min(ledge!.wallPos, ledge!.tipPos)).toBeGreaterThanOrEqual(
          wall - 0.01,
        );
        expect(Math.max(ledge!.wallPos, ledge!.tipPos)).toBeLessThanOrEqual(
          stack.widthMm - wall + 0.01,
        );
      }
      expect(ledge!.zTop).toBeGreaterThan(ledge!.zWedgeBottom);
      expect(ledge!.zWedgeBottom).toBeGreaterThan(stack.baseZ);
    }
  });

  it("builds a printed-plate socket with a top slot on a full-side ledge", () => {
    const params = {
      unitsX: 1,
      unitsY: 1,
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true as const,
      wallThicknessMm: 1.2,
      pocketOffsetMm: 1.2,
      labelSlot: true,
      labelStyle: "printed" as const,
      frontSide: "east" as const,
      lipDesign: "none" as const,
      pockets: [],
    };
    const stack = binFloorStack(params);
    const [ledge] = labelLedgeSpecs(params, stack);
    expect(ledge).toBeDefined();
    expect(ledge!.side).toBe("east");
    expect(ledge!.style).toBe("printed");
    expect(ledge!.along1 - ledge!.along0).toBeGreaterThan(20);
    expect(ledge!.plateSlot).toBeDefined();
    expect(ledge!.plateSlot!.cornerRadiusMm).toBe(
      GRIDFINITY.labelPrintedSlotCornerRadiusMm,
    );
    expect(ledge!.tipPos).toBeLessThan(ledge!.wallPos);
    const slotAlong = ledge!.plateSlot!.along1 - ledge!.plateSlot!.along0;
    const slotDepth = Math.abs(ledge!.plateSlot!.tipPos - ledge!.plateSlot!.wallPos);
    const expected = printedLabelPlateSizeMm({
      unitsAlong: 1,
      wallThicknessMm: 1.2,
      interiorWallThicknessMm: 0.8,
    });
    // East wall uses depth (unitsY=1) as the along span for a 1x1 bin.
    expect(slotAlong).toBeCloseTo(expected.alongMm, 4);
    expect(slotDepth).toBeCloseTo(expected.depthMm, 4);
  });

  it("matches the shared plate helper for divided south walls", () => {
    const params = {
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true as const,
      wallThicknessMm: 1.2,
      pocketOffsetMm: 1.2,
      compartmentsX: 2,
      compartmentsY: 1,
      labelSlot: true,
      labelStyle: "printed" as const,
      frontSide: "south" as const,
      lipDesign: "none" as const,
      pockets: [],
    };
    const stack = binFloorStack(params);
    const ledges = labelLedgeSpecs(params, stack);
    expect(ledges).toHaveLength(2);
    const expected = printedLabelPlateSizeMm({
      unitsAlong: 2,
      compartmentsAlong: 2,
      wallThicknessMm: 1.2,
      interiorWallThicknessMm: stack.interiorWallThicknessMm,
    });
    for (const ledge of ledges) {
      const slotAlong = ledge.plateSlot!.along1 - ledge.plateSlot!.along0;
      const slotDepth = Math.abs(ledge.plateSlot!.tipPos - ledge.plateSlot!.wallPos);
      expect(slotAlong).toBeCloseTo(expected.alongMm, 4);
      expect(slotDepth).toBeCloseTo(expected.depthMm, 4);
      expect(ledge.plateSlot!.cornerRadiusMm).toBeCloseTo(
        expected.cornerRadiusMm,
        5,
      );
    }
  });
});

describe("fingerScoopSpecs", () => {
  it("defaults the scoop to the wall opposite the label and spans the full side", () => {
    const params = {
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true as const,
      wallThicknessMm: 1.2,
      pocketOffsetMm: 1.2,
      frontSide: "south" as const,
      fingerScoop: true,
      lipDesign: "none" as const,
      pockets: [],
    };
    const stack = binFloorStack(params);
    const [scoop] = fingerScoopSpecs(params, stack);
    expect(scoop).toBeDefined();
    expect(scoop!.side).toBe("north");
    expect(scoop!.along0).toBeCloseTo(stack.wallThicknessMm, 5);
    expect(scoop!.along1).toBeCloseTo(stack.widthMm - stack.wallThicknessMm, 5);
    expect(scoop!.radiusMm).toBe(GRIDFINITY.fingerScoopRadiusMm);
    expect(scoop!.intoSign).toBe(-1);
  });

  it("respects side and radius while always spanning wall to wall", () => {
    const params = {
      unitsX: 2,
      unitsY: 1,
      heightUnits: 6,
      profile: DEFAULT_GRIDFINITY_PROFILE,
      magnets: false,
      tray: true as const,
      wallThicknessMm: 1.2,
      pocketOffsetMm: 1.2,
      frontSide: "south" as const,
      fingerScoop: true,
      fingerScoopSide: "south" as const,
      fingerScoopRadiusMm: 10,
      lipDesign: "none" as const,
      pockets: [],
    };
    const stack = binFloorStack(params);
    const [scoop] = fingerScoopSpecs(params, stack);
    expect(scoop).toBeDefined();
    expect(scoop!.side).toBe("south");
    expect(scoop!.along0).toBeCloseTo(stack.wallThicknessMm, 5);
    expect(scoop!.along1).toBeCloseTo(stack.widthMm - stack.wallThicknessMm, 5);
    expect(scoop!.radiusMm).toBe(10);
    expect(scoop!.intoSign).toBe(1);
  });
});
