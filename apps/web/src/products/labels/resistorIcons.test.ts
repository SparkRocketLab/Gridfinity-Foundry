import { describe, expect, it } from "vitest";
import { RESISTOR_PACKAGES } from "@gridfinity-studio/labels";
import { resistorImageUrl } from "./HardwareIcons";

describe("resistor icons", () => {
  it("maps every package to a public SVG", () => {
    expect(RESISTOR_PACKAGES.length).toBeGreaterThan(0);
    for (const pkg of RESISTOR_PACKAGES) {
      expect(resistorImageUrl(pkg)).toBe(`/labels/resistors/${pkg}.svg`);
    }
  });
});
