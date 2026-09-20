import { describe, expect, it } from "vitest";
import {
  libraryIconDataUrl,
  libraryIconSvg,
  searchLibraryIcons,
} from "./itemIcons";

describe("itemIcons", () => {
  it("returns suggested icons when the query is empty", () => {
    const icons = searchLibraryIcons("");
    expect(icons.length).toBeGreaterThan(10);
    expect(icons).toContain("package");
  });

  it("finds lucide icons by name fragment", () => {
    const icons = searchLibraryIcons("wrench");
    expect(icons.some((name) => name.includes("wrench"))).toBe(true);
  });

  it("renders a data URL for a known lucide icon", () => {
    const svg = libraryIconSvg("package");
    const href = libraryIconDataUrl("package");
    expect(svg).toContain("<svg");
    expect(href).toMatch(/^data:image\/svg\+xml/);
  });
});
