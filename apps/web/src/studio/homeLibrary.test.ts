import { describe, expect, it } from "vitest";
import { designsForProduct, recentDesigns } from "./homeLibrary";

const projects = [
  { id: "1", product: "box", title: "A" },
  { id: "2", product: "baseplate", title: "B" },
  { id: "3", product: "box", title: "C" },
  { id: "4", product: "labels", title: "D" },
];

describe("recentDesigns", () => {
  it("keeps the first 10 designs", () => {
    const rows = Array.from({ length: 12 }, (_, index) => index);
    expect(recentDesigns(rows)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});

describe("designsForProduct", () => {
  it("returns every saved design of that type", () => {
    expect(designsForProduct(projects, "box").map((project) => project.id)).toEqual([
      "1",
      "3",
    ]);
  });
});
