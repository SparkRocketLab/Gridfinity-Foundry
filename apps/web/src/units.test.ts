import { describe, expect, it } from "vitest";
import {
  MM_PER_INCH,
  displayToMm,
  lengthLabel,
  mmToDisplay,
} from "./units.js";

describe("length units", () => {
  it("round-trips common Gridfinity sizes", () => {
    expect(mmToDisplay(42, "mm")).toBe(42);
    expect(mmToDisplay(42, "in")).toBeCloseTo(42 / MM_PER_INCH, 3);
    expect(displayToMm(42, "mm")).toBe(42);
    expect(displayToMm(1, "in")).toBeCloseTo(MM_PER_INCH);
  });

  it("labels units", () => {
    expect(lengthLabel("mm")).toBe("mm");
    expect(lengthLabel("in")).toBe("in");
  });
});
