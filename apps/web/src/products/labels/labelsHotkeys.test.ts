import { describe, expect, it } from "vitest";
import { shouldAddLabelOnReturn } from "./labelsHotkeys";

function targetMatching(selectorPart: string) {
  return {
    closest: (selector: string) =>
      selector.includes(selectorPart) ? {} : null,
  };
}

describe("shouldAddLabelOnReturn", () => {
  it("adds from Return in a text field", () => {
    expect(
      shouldAddLabelOnReturn({
        key: "Enter",
        target: targetMatching("input") as EventTarget,
      }),
    ).toBe(true);
  });

  it("ignores Return while the standard picker is open", () => {
    expect(
      shouldAddLabelOnReturn({
        key: "Enter",
        target: targetMatching("label-picker-menu") as EventTarget,
      }),
    ).toBe(false);
  });

  it("lets buttons and selects keep Return", () => {
    expect(
      shouldAddLabelOnReturn({
        key: "Enter",
        target: targetMatching("button") as EventTarget,
      }),
    ).toBe(false);
    expect(
      shouldAddLabelOnReturn({
        key: "Enter",
        target: targetMatching("select") as EventTarget,
      }),
    ).toBe(false);
  });

  it("ignores modified or repeating Return", () => {
    expect(shouldAddLabelOnReturn({ key: "Enter", metaKey: true })).toBe(false);
    expect(shouldAddLabelOnReturn({ key: "Enter", repeat: true })).toBe(false);
    expect(shouldAddLabelOnReturn({ key: " " })).toBe(false);
  });
});
