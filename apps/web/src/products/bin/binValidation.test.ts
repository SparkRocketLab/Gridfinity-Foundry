import { describe, expect, it } from "vitest";
import { interiorWallLimitMessage, wallLimitMessage } from "./binValidation";

describe("bin wall hints", () => {
  it("is silent when the requested thickness is accepted", () => {
    expect(wallLimitMessage(1.2, 1.2)).toBeNull();
    expect(interiorWallLimitMessage(0.8, 0.8)).toBeNull();
  });

  it("explains a clamped outer wall", () => {
    expect(wallLimitMessage(20, 8.4)).toMatch(/limited to 8\.4 mm/i);
  });

  it("explains a clamped interior wall", () => {
    expect(interiorWallLimitMessage(12, 3.5)).toMatch(
      /Interior wall thickness limited to 3\.5 mm/,
    );
  });
});
