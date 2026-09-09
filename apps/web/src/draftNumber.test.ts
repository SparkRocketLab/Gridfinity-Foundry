import { describe, expect, it } from "vitest";
import { finalizeNumericValue, liveNumericValue } from "./draftNumber.js";

describe("liveNumericValue", () => {
  it("does not commit a partial value below the minimum", () => {
    expect(liveNumericValue("3", 10, 100)).toBeUndefined();
  });

  it("commits once the typed value is in range", () => {
    expect(liveNumericValue("30", 10, 100)).toBe(30);
  });

  it("ignores empty and non-numeric drafts", () => {
    expect(liveNumericValue("", 10, 100)).toBeUndefined();
    expect(liveNumericValue("-", 10, 100)).toBeUndefined();
  });
});

describe("finalizeNumericValue", () => {
  it("clamps a too-small finished edit to the minimum", () => {
    expect(finalizeNumericValue("3", 10, 100, 42)).toBe(10);
  });

  it("keeps an in-range finished edit", () => {
    expect(finalizeNumericValue("30", 10, 100, 42)).toBe(30);
  });

  it("restores the last value when the field is cleared", () => {
    expect(finalizeNumericValue("", 10, 100, 42)).toBe(42);
  });
});
