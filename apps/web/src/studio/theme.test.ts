import { describe, expect, it } from "vitest";
import { resolveTheme } from "./theme";

describe("resolveTheme", () => {
  it("keeps an explicit Latte or Mocha choice", () => {
    expect(resolveTheme("latte", true)).toBe("latte");
    expect(resolveTheme("mocha", false)).toBe("mocha");
  });

  it("follows the system appearance when nothing is stored", () => {
    expect(resolveTheme(null, true)).toBe("mocha");
    expect(resolveTheme(null, false)).toBe("latte");
    expect(resolveTheme("nope", true)).toBe("mocha");
  });
});
