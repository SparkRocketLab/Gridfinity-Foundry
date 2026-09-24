import type { DepthProfile, GridfinityProfile } from "@gridfinity-studio/document";
import { DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import { heightMm } from "./math.js";
import {
  meshBoundsForLayoutFace,
  meshPocketDepthMm,
  type MeshCutoutMode,
  type MeshLayoutFace,
} from "./shapes.js";

/** Stacking lip band in the insert height diagram (mm). */
export const INSERT_LIP_MM = 5;

/** Male Gridfinity socket band in the insert height diagram (mm). */
export const INSERT_SOCKET_MM = 6.4;

/** Default solid floor between pocket and socket (mm). */
export const INSERT_POCKET_OFFSET_DEFAULT_MM = 0;

export const INSERT_POCKET_DEPTH_DEFAULT_MM = 20;

export const TRACE_OFFSET_STEP_MM = 1.5;

export const TRACE_OFFSET_LEVELS = ["none", "small", "medium", "large"] as const;

export type TraceOffsetLevel = (typeof TRACE_OFFSET_LEVELS)[number];

export type InsertStackOptions = {
  pocketDepthMm: number;
  pocketOffsetMm: number;
};

export function insertStackHeightMm(options: InsertStackOptions): number {
  const depth = Math.max(0, options.pocketDepthMm);
  const offset = Math.max(0, options.pocketOffsetMm);
  return INSERT_LIP_MM + depth + offset + INSERT_SOCKET_MM;
}

export function insertHeightUnits(
  stackMm: number,
  heightUnitMm: number = DEFAULT_GRIDFINITY_PROFILE.heightUnitMm,
): number {
  const pitch = heightUnitMm > 0 ? heightUnitMm : DEFAULT_GRIDFINITY_PROFILE.heightUnitMm;
  return Math.max(0, stackMm) / pitch;
}

export function clampInsertHeightUnits(value: number, max = 20): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 1;
  }
  return Math.min(max, value);
}

export function insertPrintHeightMm(
  heightUnits: number,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
): number {
  return heightMm(heightUnits, profile);
}

export function insertHeightFromPocketing(
  options: InsertStackOptions,
  profile: GridfinityProfile = DEFAULT_GRIDFINITY_PROFILE,
): { stackMm: number; heightUnits: number; printMm: number } {
  const stackMm = insertStackHeightMm(options);
  const heightUnits = insertHeightUnits(stackMm, profile.heightUnitMm);
  return {
    stackMm,
    heightUnits,
    printMm: stackMm,
  };
}

export function traceOffsetMm(level: TraceOffsetLevel): number {
  const steps: Record<TraceOffsetLevel, number> = {
    none: 0,
    small: 1,
    medium: 2,
    large: 3,
  };
  return steps[level] * TRACE_OFFSET_STEP_MM;
}

export function traceOffsetLevelFromMm(offsetMm: number): TraceOffsetLevel {
  const steps = Math.round(Math.max(0, offsetMm) / TRACE_OFFSET_STEP_MM);
  if (steps <= 0) {
    return "none";
  }
  if (steps === 1) {
    return "small";
  }
  if (steps === 2) {
    return "medium";
  }
  return "large";
}

export function pocketDepthFromProfile(
  profile: DepthProfile,
  fallbackMm: number,
): number {
  if (profile.kind === "constant") {
    return profile.depthMm;
  }
  if (profile.kind === "stepped") {
    return profile.steps.reduce(
      (max, step) => Math.max(max, step.depthMm),
      fallbackMm,
    );
  }
  return fallbackMm;
}

export function maxPocketDepthMm(
  tools: Array<{
    depthProfile: DepthProfile;
    meshBoundsMm?: { sizeX: number; sizeY: number; sizeZ: number };
    meshLayoutFace?: MeshLayoutFace;
    meshCutoutMode?: MeshCutoutMode;
    clearanceMm?: number;
  }>,
  fallbackMm: number,
): number {
  if (tools.length === 0) {
    return fallbackMm;
  }
  return tools.reduce((max, tool) => {
    if (tool.meshBoundsMm) {
      const clear = Math.max(0, tool.clearanceMm ?? 0);
      const remapped = meshBoundsForLayoutFace(
        tool.meshBoundsMm,
        tool.meshLayoutFace,
      );
      return Math.max(max, meshPocketDepthMm(remapped.sizeZ, clear));
    }
    return Math.max(
      max,
      pocketDepthFromProfile(tool.depthProfile, fallbackMm),
    );
  }, 0);
}
