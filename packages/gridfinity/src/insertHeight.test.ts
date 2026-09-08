import { describe, expect, it } from "vitest";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import {
  INSERT_LIP_MM,
  INSERT_SOCKET_MM,
  TRACE_OFFSET_STEP_MM,
  insertHeightFromPocketing,
  insertHeightUnits,
  insertPrintHeightMm,
  insertStackHeightMm,
  maxPocketDepthMm,
  traceOffsetLevelFromMm,
  traceOffsetMm,
} from "./insertHeight.js";

describe("insert stack height", () => {
  it("sums lip, pocket depth, pocket offset, and socket", () => {
    expect(
      insertStackHeightMm({
        pocketDepthMm: 12,
        pocketOffsetMm: 2,
      }),
    ).toBeCloseTo(INSERT_LIP_MM + 12 + 2 + INSERT_SOCKET_MM);
  });

  it("reports exact Gridfinity units without snapping", () => {
    const stack = INSERT_LIP_MM + 12 + 2 + INSERT_SOCKET_MM;
    const units = insertHeightUnits(stack, DEFAULT_GRIDFINITY_PROFILE.heightUnitMm);
    expect(units).toBeCloseTo(stack / 7);
    expect(insertPrintHeightMm(units, DEFAULT_GRIDFINITY_PROFILE)).toBeCloseTo(stack);
  });

  it("scales units when pocket offset changes", () => {
    const none = insertHeightFromPocketing({
      pocketDepthMm: 12,
      pocketOffsetMm: 0,
    });
    const withFloor = insertHeightFromPocketing({
      pocketDepthMm: 12,
      pocketOffsetMm: 2,
    });
    expect(withFloor.stackMm).toBeCloseTo(none.stackMm + 2);
    expect(withFloor.heightUnits).toBeCloseTo(withFloor.stackMm / 7);
    expect(withFloor.heightUnits).toBeGreaterThan(none.heightUnits);
  });
});

describe("trace offset", () => {
  it("adds 1.5 mm per level", () => {
    expect(traceOffsetMm("none")).toBe(0);
    expect(traceOffsetMm("small")).toBe(TRACE_OFFSET_STEP_MM);
    expect(traceOffsetMm("medium")).toBe(3);
    expect(traceOffsetMm("large")).toBe(4.5);
  });

  it("maps stored millimeters back to a named level", () => {
    expect(traceOffsetLevelFromMm(0)).toBe("none");
    expect(traceOffsetLevelFromMm(1.5)).toBe("small");
    expect(traceOffsetLevelFromMm(3)).toBe("medium");
    expect(traceOffsetLevelFromMm(4.4)).toBe("large");
  });
});

describe("maxPocketDepthMm", () => {
  it("reads the deepest constant pocket", () => {
    expect(
      maxPocketDepthMm(
        [
          { depthProfile: { kind: "constant", depthMm: 8 } },
          { depthProfile: { kind: "constant", depthMm: 14 } },
        ],
        12,
      ),
    ).toBe(14);
  });
});
