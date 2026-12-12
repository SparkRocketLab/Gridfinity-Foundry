import { describe, expect, it } from "vitest";
import { librarySaveTarget } from "./librarySave";

describe("librarySaveTarget", () => {
  it("rejects a blank name", () => {
    expect(librarySaveTarget(null, "   ", "new")).toBeNull();
  });

  it("stores a first save under a new id", () => {
    expect(librarySaveTarget(null, " Drawer ", "new")).toEqual({
      id: "new",
      title: "Drawer",
    });
  });

  it("updates the open design when the name is unchanged", () => {
    expect(
      librarySaveTarget({ id: "saved", title: "Drawer" }, "Drawer", "new"),
    ).toEqual({ id: "saved", title: "Drawer" });
  });

  it("keeps the previous design when the name changes", () => {
    expect(
      librarySaveTarget({ id: "saved", title: "Drawer" }, "Shelf", "new"),
    ).toEqual({ id: "new", title: "Shelf" });
  });
});
