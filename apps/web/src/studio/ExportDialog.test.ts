import { describe, expect, it } from "vitest";
import { exportDialogIntro, exportDialogTitle } from "./ExportDialog";

describe("export dialog copy", () => {
  it("titles STL and STEP exports", () => {
    expect(exportDialogTitle("stl")).toBe("Exporting STL");
    expect(exportDialogTitle("step")).toBe("Exporting STEP");
  });

  it("titles a Bambu 3MF export", () => {
    expect(exportDialogTitle("bambu-3mf")).toBe("Exporting Bambu 3MF");
    expect(exportDialogIntro("baseplate", "bambu-3mf")).toMatch(
      /Bambu Studio 3MF/i,
    );
  });

  it("titles a Prusa 3MF export", () => {
    expect(exportDialogTitle("prusa-3mf")).toBe("Exporting Prusa 3MF");
    expect(exportDialogIntro("baseplate", "prusa-3mf")).toMatch(
      /PrusaSlicer 3MF/i,
    );
  });

  it("describes a baseplate solid rebuild", () => {
    expect(exportDialogIntro("baseplate", "stl")).toMatch(/watertight solid/i);
    expect(exportDialogIntro("baseplate", "step")).toMatch(/STEP/i);
  });

  it("describes writing an insert solid", () => {
    expect(exportDialogIntro("insert", "stl")).toMatch(/insert solid/i);
    expect(exportDialogIntro("insert", "step")).toMatch(/SolidWorks/);
    expect(exportDialogIntro("meshCutout", "step")).toMatch(/SolidWorks/);
  });

  it("describes an insert 3MF as the insert", () => {
    expect(exportDialogIntro("insert", "bambu-3mf")).toBe(
      "Writing a Bambu Studio 3MF of the insert.",
    );
    expect(exportDialogIntro("insert", "prusa-3mf")).toBe(
      "Writing a PrusaSlicer 3MF of the insert.",
    );
    expect(exportDialogIntro("meshCutout", "bambu-3mf")).toBe(
      "Writing a Bambu Studio 3MF of the cutout.",
    );
    expect(exportDialogIntro("meshCutout", "prusa-3mf")).toBe(
      "Writing a PrusaSlicer 3MF of the cutout.",
    );
  });

  it("describes writing a bin solid", () => {
    expect(exportDialogIntro("bin", "stl")).toMatch(/bin solid/i);
    expect(exportDialogIntro("bin", "step")).toMatch(/STEP/i);
  });

  it("describes a bin 3MF as the bin", () => {
    expect(exportDialogIntro("bin", "bambu-3mf")).toBe(
      "Writing a Bambu Studio 3MF of the bin.",
    );
    expect(exportDialogIntro("bin", "prusa-3mf")).toBe(
      "Writing a PrusaSlicer 3MF of the bin.",
    );
  });

  it("describes a SolidCraft export", () => {
    expect(exportDialogTitle("solidcraft")).toBe("Exporting SolidCraft");
    expect(exportDialogIntro("bin", "solidcraft")).toMatch(/editable/i);
    expect(exportDialogIntro("baseplate", "solidcraft")).toMatch(/socket plate/i);
    expect(exportDialogIntro("insert", "solidcraft")).toMatch(/traced pocket/i);
    expect(exportDialogIntro("meshCutout", "solidcraft")).toMatch(/footprint pocket/i);
  });
});
