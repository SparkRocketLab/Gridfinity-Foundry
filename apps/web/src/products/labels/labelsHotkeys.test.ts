import { describe, expect, it } from "vitest";
import { shouldAddLabelOnReturn } from "./labelsHotkeys";

function targetMatching(selectorPart: string): EventTarget {
  return {
    closest: (selector: string) =>
      selector.includes(selectorPart) ? {} : null,
  } as unknown as EventTarget;
}

describe("shouldAddLabelOnReturn", () => {
  it("adds from Return in a text field", () => {
    expect(
      shouldAddLabelOnReturn({
        key: "Enter",
        target: targetMatching("input"),
      }),
    ).toBe(true);
  });

  it("ignores Return while the standard picker is open", () => {
    expect(
      shouldAddLabelOnReturn({
        key: "Enter",
        target: targetMatching("label-picker-menu"),
      }),
    ).toBe(false);
  });

  it("lets buttons and selects keep Return", () => {
    expect(
      shouldAddLabelOnReturn({
        key: "Enter",
        target: targetMatching("button"),
      }),
    ).toBe(false);
    expect(
      shouldAddLabelOnReturn({
        key: "Enter",
        target: targetMatching("select"),
      }),
    ).toBe(false);
  });

  it("ignores modified or repeating Return", () => {
    expect(shouldAddLabelOnReturn({ key: "Enter", metaKey: true })).toBe(false);
    expect(shouldAddLabelOnReturn({ key: "Enter", repeat: true })).toBe(false);
    expect(shouldAddLabelOnReturn({ key: " " })).toBe(false);
  });
});
