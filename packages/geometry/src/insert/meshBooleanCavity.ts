import type { StudioDocument, Transform2D } from "@gridfinity-studio/document";
import {
  isMeshTool,
  MESH_EMBED_FRACTION,
  meshFacePreRotation,
  normalizeMeshCutoutMode,
  normalizeMeshLayoutFace,
  type MeshLayoutFace,
} from "@gridfinity-studio/gridfinity";
import { getManifold, importSTLAsMesh, MeshShape, type Shape3D } from "replicad";
import type { BuiltMesh } from "../baseplate/meshBuilder.js";
import {
  blobFromBytes,
  formatCadError,
  importCadSolid,
  offsetSolidDetailed,
} from "../opencascade/importCad.js";
import { isManifoldReady } from "../opencascade/manifoldRuntime.js";

type MeshBBox = {
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
};

function meshShapeBounds(shape: MeshShape): MeshBBox {
  const box = shape.boundingBox;
  const [[minX, minY, minZ], [maxX, maxY, maxZ]] = box.bounds;
  return {
    sizeX: Math.max(0.01, maxX - minX),
    sizeY: Math.max(0.01, maxY - minY),
    sizeZ: Math.max(0.01, maxZ - minZ),
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
  };
}

/**
 * Expand the cutter by clearance (uniform offset).
 *
 * Prefers Manifold minkowski-sum with a clearance cube after simplifying the
 * mesh (cheaper and more stable). Falls back to AABB scale about center.
 */
export type MeshExpandMethod = "none" | "minkowski" | "aabb-scale";

export type MeshExpandResult = {
  shape: MeshShape;
  method: MeshExpandMethod;
  requestedMm: number;
  growthMm: { x: number; y: number; z: number };
};

function meshBoundsGrowthMm(
  before: MeshBBox,
  after: MeshBBox,
): MeshExpandResult["growthMm"] {
  return {
    x: (after.sizeX - before.sizeX) / 2,
    y: (after.sizeY - before.sizeY) / 2,
    z: (after.sizeZ - before.sizeZ) / 2,
  };
}

export function expandMeshShapeDetailed(
  shape: MeshShape,
  clearanceMm: number,
): MeshExpandResult {
  const before = meshShapeBounds(shape);
  if (!Number.isFinite(clearanceMm) || clearanceMm < 1e-6) {
    return {
      shape,
      method: "none",
      requestedMm: clearanceMm,
      growthMm: { x: 0, y: 0, z: 0 },
    };
  }
  const diag = Math.hypot(before.sizeX, before.sizeY, before.sizeZ);
  const simplifyTol = Math.max(
    0.15,
    Math.min(clearanceMm * 0.4, Math.max(0.15, diag * 0.015)),
  );
  const working = trySimplify(shape, simplifyTol);

  try {
    const api = getManifold();
    const kernel = api.Manifold.cube(
      [2 * clearanceMm, 2 * clearanceMm, 2 * clearanceMm],
      true,
    );
    try {
      const expanded = working.wrapped.minkowskiSum(kernel);
      if (typeof expanded.isEmpty === "function" && expanded.isEmpty()) {
        throw new Error("Clearance minkowski produced an empty mesh");
      }
      const next = trySimplify(new MeshShape(expanded), simplifyTol);
      return {
        shape: next,
        method: "minkowski",
        requestedMm: clearanceMm,
        growthMm: meshBoundsGrowthMm(before, meshShapeBounds(next)),
      };
    } finally {
      if (typeof kernel.delete === "function") {
        kernel.delete();
      }
    }
  } catch {
    const cx = (before.min.x + before.max.x) / 2;
    const cy = (before.min.y + before.max.y) / 2;
    const cz = (before.min.z + before.max.z) / 2;
    const fx =
      (before.sizeX + 2 * clearanceMm) / Math.max(0.01, before.sizeX);
    const fy =
      (before.sizeY + 2 * clearanceMm) / Math.max(0.01, before.sizeY);
    const fz =
      (before.sizeZ + 2 * clearanceMm) / Math.max(0.01, before.sizeZ);
    const expanded = working.wrapped
      .translate([-cx, -cy, -cz])
      .scale([fx, fy, fz])
      .translate([cx, cy, cz]);
    const next = new MeshShape(expanded);
    return {
      shape: next,
      method: "aabb-scale",
      requestedMm: clearanceMm,
      growthMm: meshBoundsGrowthMm(before, meshShapeBounds(next)),
    };
  }
}

export function expandMeshShape(
  shape: MeshShape,
  clearanceMm: number,
): MeshShape {
  return expandMeshShapeDetailed(shape, clearanceMm).shape;
}

export function placeMeshShapeCutter(
  shape: MeshShape,
  transform: Transform2D,
  cavityTopZ: number,
  layoutFace?: MeshLayoutFace,
  embedFraction = MESH_EMBED_FRACTION,
  extraBurialMm = 0,
): MeshShape {
  const bounds = meshShapeBounds(shape);
  let placed = shape.translate(-bounds.min.x, -bounds.min.y, -bounds.min.z);
  placed = placed.translate(-bounds.sizeX / 2, -bounds.sizeY / 2, 0);
  const pre = meshFacePreRotation(layoutFace);
  if (pre) {
    placed = placed.rotate(pre.angleDeg, [0, 0, 0], pre.axis);
    const after = meshShapeBounds(placed);
    placed = placed.translate(
      -after.min.x - after.sizeX / 2,
      -after.min.y - after.sizeY / 2,
      -after.min.z,
    );
  }
  if (transform.mirrored) {
    placed = placed.mirror("YZ");
  }
  if (Math.abs(transform.rotationDeg) > 1e-6) {
    placed = placed.rotate(transform.rotationDeg, [0, 0, 0], [0, 0, 1]);
  }
  const height = meshShapeBounds(placed).sizeZ;
  const frac = Math.min(1, Math.max(0.05, embedFraction));
  const buryExtra = Math.max(0, extraBurialMm);
  const zLift = cavityTopZ + 1 - height * frac - buryExtra;
  return placed.translate(
    transform.translation.x,
    transform.translation.y,
    zLift,
  );
}

/** Fast preview mesh: reuse Manifold normals, else flat face normals. */
function meshShapeToBuiltMesh(shape: MeshShape): BuiltMesh {
  const mesh = shape.mesh();
  const positions = new Float32Array(mesh.vertices);
  const indices = Uint32Array.from(mesh.triangles);
  if (mesh.normals.length === positions.length) {
    return {
      positions,
      normals: new Float32Array(mesh.normals),
      indices,
    };
  }
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i]! * 3;
    const ib = indices[i + 1]! * 3;
    const ic = indices[i + 2]! * 3;
    const ax = positions[ia]!;
    const ay = positions[ia + 1]!;
    const az = positions[ia + 2]!;
    const bx = positions[ib]!;
    const by = positions[ib + 1]!;
    const bz = positions[ib + 2]!;
    const cx = positions[ic]!;
    const cy = positions[ic + 1]!;
    const cz = positions[ic + 2]!;
    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    for (const base of [ia, ib, ic]) {
      normals[base] = nx;
      normals[base + 1] = ny;
      normals[base + 2] = nz;
    }
  }
  return { positions, normals, indices };
}

function trySimplify(shape: MeshShape, tolerance: number): MeshShape {
  try {
    return shape.simplify(tolerance);
  } catch {
    return shape;
  }
}

/**
 * Convert a STEP solid to a Manifold mesh.
 * Prefer OC→MeshShape; when that is non-manifold (common on complex STEP),
 * build a convex hull from tessellation vertices so Z-sweep can run.
 */
export type StepMeshMethod = "manifold" | "hull";

export type StepMeshResult = {
  shape: MeshShape;
  method: StepMeshMethod;
};

export function meshShapeFromStepSolidDetailed(solid: Shape3D): StepMeshResult {
  try {
    const direct = solid.meshShape({
      tolerance: 0.35,
      angularTolerance: 0.7,
    });
    return { shape: trySimplify(direct, 0.2), method: "manifold" };
  } catch {
    // fall through to hull
  }
  return { shape: meshShapeFromStepHull(solid), method: "hull" };
}

export function meshShapeFromStepSolid(solid: Shape3D): MeshShape {
  return meshShapeFromStepSolidDetailed(solid).shape;
}

function formatGrowthMm(growthMm: { x: number; y: number; z: number }): string {
  return `${growthMm.x.toFixed(2)} × ${growthMm.y.toFixed(2)} × ${growthMm.z.toFixed(2)} mm`;
}

function meshShapeFromStepHull(solid: Shape3D): MeshShape {
  const mesh = solid.mesh({ tolerance: 0.45, angularTolerance: 0.8 });
  const api = getManifold();
  const vertCount = Math.floor(mesh.vertices.length / 3);
  if (vertCount < 4) {
    throw new Error("STEP tessellation has too few vertices for a hull cutter");
  }
  const target = Math.min(600, vertCount);
  const stride = Math.max(1, Math.ceil(vertCount / target));
  const parts: Array<ReturnType<typeof api.Manifold.cube>> = [];
  try {
    for (let i = 0; i < vertCount; i += stride) {
      const base = i * 3;
      parts.push(
        api.Manifold.cube([0.2, 0.2, 0.2], true).translate([
          mesh.vertices[base]!,
          mesh.vertices[base + 1]!,
          mesh.vertices[base + 2]!,
        ]),
      );
    }
    const hulled = api.Manifold.hull(parts);
    if (typeof hulled.isEmpty === "function" && hulled.isEmpty()) {
      throw new Error("STEP hull cutter is empty");
    }
    return trySimplify(new MeshShape(hulled), 0.25);
  } finally {
    for (const part of parts) {
      if (typeof part.delete === "function") {
        part.delete();
      }
    }
  }
}

export type MeshBooleanCutResult = {
  mesh: BuiltMesh;
  diagnostics: Array<{ message: string; severity: "error" | "warning" }>;
};

export type MeshBooleanProgress = {
  label: string;
  fraction: number;
};

/** Vertical step when sweeping a hollow STL cutter clear of the pocket. */
export const MESH_CUT_Z_SWEEP_STEP_MM = 0.5;

/**
 * Extend a cutter along +Z by minkowski-sum with a thin vertical rod.
 * Equivalent to the discrete Z-sweep volume in one boolean.
 */
export function extrudeMeshCutterAlongZ(
  shape: MeshShape,
  lengthMm: number,
): MeshShape {
  if (!Number.isFinite(lengthMm) || lengthMm < 1e-6) {
    return shape;
  }
  const api = getManifold();
  // Tiny radius keeps XY growth negligible vs print clearance.
  const rod = api.Manifold.cylinder(lengthMm, 0.02, -1, 8, false);
  try {
    const swept = shape.wrapped.minkowskiSum(rod);
    if (typeof swept.isEmpty === "function" && swept.isEmpty()) {
      throw new Error("Z-sweep minkowski produced an empty mesh");
    }
    return trySimplify(new MeshShape(swept), 0.2);
  } finally {
    if (typeof rod.delete === "function") {
      rod.delete();
    }
  }
}

function cutMeshWithZSweepDiscrete(
  bin: MeshShape,
  placed: MeshShape,
  stopAboveZ: number,
  stepMm: number,
  onStep?: (stepIndex: number, cutterMinZ: number) => void,
): { bin: MeshShape; steps: number } {
  const step = Math.max(1e-3, stepMm);
  let cutter = placed;
  let current = bin;
  let steps = 0;
  const startMinZ = meshShapeBounds(cutter).min.z;
  const maxSteps = Math.max(
    1,
    Math.ceil((stopAboveZ - startMinZ) / step) + 3,
  );

  current = trySimplify(current.cut(cutter), 0.2);
  void current.numTri();
  steps += 1;
  onStep?.(steps, startMinZ);

  while (meshShapeBounds(cutter).min.z <= stopAboveZ && steps < maxSteps) {
    cutter = cutter.translate(0, 0, step);
    const minZ = meshShapeBounds(cutter).min.z;
    current = trySimplify(current.cut(cutter), 0.2);
    void current.numTri();
    steps += 1;
    onStep?.(steps, minZ);
  }

  return { bin: current, steps };
}

/**
 * Subtract `placed` from `bin` after extending the cutter along +Z until its
 * bottom clears `stopAboveZ` (cavity opening). Prefers one minkowski fuse +
 * one cut; falls back to discrete {@link MESH_CUT_Z_SWEEP_STEP_MM} steps.
 */
export function cutMeshWithZSweep(
  bin: MeshShape,
  placed: MeshShape,
  stopAboveZ: number,
  stepMm = MESH_CUT_Z_SWEEP_STEP_MM,
  onStep?: (stepIndex: number, cutterMinZ: number) => void,
): { bin: MeshShape; steps: number } {
  const step = Math.max(1e-3, stepMm);
  const startMinZ = meshShapeBounds(placed).min.z;
  // Match discrete coverage: cuts from 0 through stopAboveZ + one step.
  const sweepLength = Math.max(0, stopAboveZ - startMinZ) + step;

  if (sweepLength > 1e-6) {
    try {
      const fused = extrudeMeshCutterAlongZ(placed, sweepLength);
      onStep?.(1, startMinZ);
      const current = trySimplify(bin.cut(fused), 0.2);
      void current.numTri();
      return { bin: current, steps: 1 };
    } catch {
      // Fall through to discrete sweep.
    }
  }

  return cutMeshWithZSweepDiscrete(bin, placed, stopAboveZ, step, onStep);
}

/**
 * Cut a solid OpenCascade bin with STL/STEP mesh tools via Manifold.
 *
 * STL uses the raw mesh. STEP uses OC→MeshShape when manifold, otherwise a
 * convex hull of the tessellation (complex STEP often fails Manifold ingest).
 * Both then get clearance offset, placement, and a fused +Z sweep so the
 * cavity opens through the insert top.
 */
export async function cutBinWithStlMeshes(
  body: Shape3D,
  document: StudioDocument,
  cavityTopZ: number,
  assetBytes: Record<string, ArrayBuffer> | undefined,
  onProgress?: (progress: MeshBooleanProgress) => void,
): Promise<MeshBooleanCutResult> {
  const diagnostics: MeshBooleanCutResult["diagnostics"] = [];
  const report = (label: string, fraction: number) => {
    onProgress?.({ label, fraction });
  };
  if (!isManifoldReady()) {
    return {
      mesh: {
        positions: new Float32Array(),
        normals: new Float32Array(),
        indices: new Uint32Array(),
      },
      diagnostics: [
        {
          message: "Manifold is required for 3D mesh cavities.",
          severity: "error",
        },
      ],
    };
  }

  report("Meshing the solid bin…", 0.28);
  let bin: MeshShape;
  try {
    bin = body.meshShape({ tolerance: 0.35, angularTolerance: 0.7 });
    bin = trySimplify(bin, 0.2);
  } catch (error) {
    return {
      mesh: {
        positions: new Float32Array(),
        normals: new Float32Array(),
        indices: new Uint32Array(),
      },
      diagnostics: [
        {
          message: `Could not mesh the bin for boolean cut (${formatCadError(error)}).`,
          severity: "error",
        },
      ],
    };
  }

  const arrangement = document.arrangements[0];
  let cutCount = 0;
  const binShell = document.features.find((f) => f.kind === "binShell");
  const extraBurialMm = Math.max(
    0,
    binShell && binShell.kind === "binShell" ? (binShell.pocketOffsetMm ?? 0) : 0,
  );
  const meshTools = document.tools.filter((tool) => {
    if (
      !isMeshTool(tool) ||
      !tool.sourceAssetId ||
      normalizeMeshCutoutMode(tool.meshCutoutMode) !== "3d"
    ) {
      return false;
    }
    const asset = document.assets.find((a) => a.id === tool.sourceAssetId);
    return asset?.kind === "stl" || asset?.kind === "step";
  });

  for (let toolIndex = 0; toolIndex < meshTools.length; toolIndex += 1) {
    const tool = meshTools[toolIndex]!;
    const asset = document.assets.find((a) => a.id === tool.sourceAssetId);
    if (
      !asset ||
      (asset.kind !== "stl" && asset.kind !== "step") ||
      !tool.sourceAssetId
    ) {
      continue;
    }
    const kind = asset.kind;
    const kindLabel = kind === "step" ? "STEP" : "STL";
    const key = asset.uri ?? tool.sourceAssetId;
    const bytes = assetBytes?.[key] ?? assetBytes?.[tool.sourceAssetId];
    const placement =
      arrangement?.placements.find((p) => p.toolId === tool.id)?.transform ??
      tool.transform;
    const clearance = Math.max(
      0,
      tool.clearanceMm ?? arrangement?.clearanceMm ?? 0,
    );
    const face = normalizeMeshLayoutFace(tool.meshLayoutFace);
    const base = 0.35 + (toolIndex / Math.max(1, meshTools.length)) * 0.5;

    if (!bytes) {
      diagnostics.push({
        message: `Could not cut “${tool.name}” (missing ${kindLabel} bytes).`,
        severity: "error",
      });
      continue;
    }

    try {
      report(`Importing ${kindLabel} “${tool.name}”…`, base);
      let cutter: MeshShape;
      if (kind === "stl") {
        cutter = await importSTLAsMesh(blobFromBytes(bytes, "model/stl"));
        if (clearance > 1e-6) {
          report(
            `Offsetting ${kindLabel} by ${clearance.toFixed(2)} mm…`,
            base + 0.08,
          );
          const expanded = expandMeshShapeDetailed(cutter, clearance);
          cutter = expanded.shape;
          if (expanded.method === "aabb-scale") {
            diagnostics.push({
              message: `STL “${tool.name}” used AABB scale fallback for ${clearance.toFixed(2)} mm clearance (grew ${formatGrowthMm(expanded.growthMm)}).`,
              severity: "warning",
            });
          }
        }
      } else {
        const solid = await importCadSolid(bytes, "step");
        let shaped = solid;
        let usedSolidOffset = false;
        if (clearance > 1e-6) {
          try {
            report(
              `Offsetting ${kindLabel} by ${clearance.toFixed(2)} mm…`,
              base + 0.08,
            );
            const offset = offsetSolidDetailed(solid, clearance);
            shaped = offset.shape;
            usedSolidOffset = true;
            if (offset.method === "aabb-scale") {
              diagnostics.push({
                message: `STEP “${tool.name}” used AABB scale fallback for ${clearance.toFixed(2)} mm clearance (grew ${formatGrowthMm(offset.growthMm)}).`,
                severity: "warning",
              });
            }
          } catch {
            usedSolidOffset = false;
          }
        }
        report(`Preparing ${kindLabel} cutter…`, base + 0.12);
        const ingested = meshShapeFromStepSolidDetailed(shaped);
        cutter = ingested.shape;
        if (ingested.method === "hull") {
          diagnostics.push({
            message: `STEP “${tool.name}” used convex hull fallback for the Manifold cutter.`,
            severity: "warning",
          });
        }
        if (clearance > 1e-6 && !usedSolidOffset) {
          report(
            `Offsetting ${kindLabel} mesh by ${clearance.toFixed(2)} mm…`,
            base + 0.16,
          );
          const expanded = expandMeshShapeDetailed(cutter, clearance);
          cutter = expanded.shape;
          if (expanded.method === "aabb-scale") {
            diagnostics.push({
              message: `STEP “${tool.name}” used AABB scale fallback for ${clearance.toFixed(2)} mm clearance (grew ${formatGrowthMm(expanded.growthMm)}).`,
              severity: "warning",
            });
          }
        }
      }

      report(`Placing ${kindLabel} cutter…`, base + 0.22);
      const placed = placeMeshShapeCutter(
        cutter,
        placement,
        cavityTopZ,
        face,
        MESH_EMBED_FRACTION,
        extraBurialMm,
      );

      report(`Fusing ${kindLabel} Z-sweep…`, base + 0.35);
      const swept = cutMeshWithZSweep(
        bin,
        placed,
        cavityTopZ,
        MESH_CUT_Z_SWEEP_STEP_MM,
        () => {
          report(`Cutting ${kindLabel}…`, Math.min(0.9, base + 0.5));
        },
      );
      bin = swept.bin;

      cutCount += 1;
      const offsetNote =
        clearance > 1e-6
          ? `, ${clearance.toFixed(2)} mm offset`
          : ", no offset";
      const sweepNote =
        swept.steps === 1
          ? "fused Z-sweep"
          : `${MESH_CUT_Z_SWEEP_STEP_MM}mm Z-sweep (${swept.steps} cuts)`;
      diagnostics.push({
        message: `${kindLabel} mesh cut + ${sweepNote} for “${tool.name}”${offsetNote}.`,
        severity: "warning",
      });
    } catch (error) {
      diagnostics.push({
        message: `${kindLabel} cavity for "${tool.name}" failed (${formatCadError(error)}).`,
        severity: "error",
      });
    }
  }

  if (cutCount === 0) {
    return {
      mesh: {
        positions: new Float32Array(),
        normals: new Float32Array(),
        indices: new Uint32Array(),
      },
      diagnostics:
        diagnostics.length > 0
          ? diagnostics
          : [
              {
                message: "No mesh cavities were cut.",
                severity: "error",
              },
            ],
    };
  }

  report("Building preview mesh…", 0.94);
  return {
    mesh: meshShapeToBuiltMesh(bin),
    diagnostics,
  };
}

/** True when a 3D STL/STEP tool needs Manifold mesh booleans (+ Z-sweep). */
export function documentHasManifoldMeshTools(
  document: StudioDocument,
): boolean {
  return documentHasStlMeshTools(document);
}

/** True when a 3D STL/STEP tool needs the mesh-cavity cut path. */
export function documentHasStlMeshTools(document: StudioDocument): boolean {
  return document.tools.some((tool) => {
    if (
      !isMeshTool(tool) ||
      !tool.sourceAssetId ||
      normalizeMeshCutoutMode(tool.meshCutoutMode) !== "3d"
    ) {
      return false;
    }
    const asset = document.assets.find((a) => a.id === tool.sourceAssetId);
    return asset?.kind === "stl" || asset?.kind === "step";
  });
}
