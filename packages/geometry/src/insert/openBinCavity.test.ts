import { describe, expect, it } from "vitest";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import { GRIDFINITY } from "@gridfinity-studio/gridfinity";
import {
  binFloorStack,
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
      const topSpan = Math.max(
        ...scoop.topPoints.map((p) => p.x),
      ) - Math.min(...scoop.topPoints.map((p) => p.x));
      const bottomSpan = Math.max(
        ...scoop.bottomPoints.map((p) => p.x),
      ) - Math.min(...scoop.bottomPoints.map((p) => p.x));
      expect(topSpan).toBeGreaterThan(bottomSpan + GRIDFINITY.binLiteRibChamferMm);
      expect(scoop.topRing.length).toBe(scoop.bottomRing.length);
    }
  });
});
