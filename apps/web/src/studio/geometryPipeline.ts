import type { EvaluationResult } from "@gridfinity-studio/geometry";
import type { SolidProgress } from "./GeometryPipelineStatus";

export const EVALUATE_DEBOUNCE_MS = 150;

export const WAITING_SOLID: SolidProgress = {
  phase: "waiting",
  label: "Waiting for mesh",
  fraction: 0,
};

export function fatalEvaluationMessage(
  result: EvaluationResult,
): string | null {
  return result.diagnostics.find((d) => d.severity === "error")?.message ?? null;
}
