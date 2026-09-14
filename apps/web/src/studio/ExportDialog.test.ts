import { describe, expect, it } from "vitest";
import { exportDialogIntro, exportDialogTitle } from "./ExportDialog";

describe("export dialog copy", () => {
  it("titles STL and STEP exports", () => {
    expect(exportDialogTitle("stl")).toBe("Exporting STL");
    expect(exportDialogTitle("step")).toBe("Exporting STEP");
  });

  it("describes a baseplate solid rebuild", () => {
    expect(exportDialogIntro("baseplate", "stl")).toMatch(/watertight solid/i);
    expect(exportDialogIntro("baseplate", "step")).toMatch(/STEP/i);
  });

  it("describes writing an insert solid", () => {
    expect(exportDialogIntro("insert", "stl")).toMatch(/insert solid/i);
    expect(exportDialogIntro("insert", "step")).toMatch(/STEP/i);
  });

  it("describes writing a bin solid", () => {
    expect(exportDialogIntro("bin", "stl")).toMatch(/bin solid/i);
    expect(exportDialogIntro("bin", "step")).toMatch(/STEP/i);
  });
});
