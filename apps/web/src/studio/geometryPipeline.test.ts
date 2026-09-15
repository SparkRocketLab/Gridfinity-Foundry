import { describe, expect, it } from "vitest";
import type { EvaluationResult } from "@gridfinity-studio/geometry";
import { fatalEvaluationMessage } from "./geometryPipeline";

function result(
  diagnostics: EvaluationResult["diagnostics"],
): EvaluationResult {
  return {
    solids: [],
    curves: [],
    diagnostics,
    meshPreview: [],
  };
}

describe("fatalEvaluationMessage", () => {
  it("returns the first error diagnostic", () => {
    expect(
      fatalEvaluationMessage(
        result([
          { message: "warn", severity: "warning" },
          { message: "boom", severity: "error" },
        ]),
      ),
    ).toBe("boom");
  });

  it("returns null when there is no error", () => {
    expect(
      fatalEvaluationMessage(
        result([{ message: "ok", severity: "warning" }]),
      ),
    ).toBeNull();
  });
});
