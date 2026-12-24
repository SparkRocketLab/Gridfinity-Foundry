import type {
  StudioDocument,
  Transform2D,
} from "@gridfinity-studio/document";
import {
  isMeshTool,
  MESH_EMBED_FRACTION,
  meshFacePreRotation,
  normalizeMeshCutoutMode,
  normalizeMeshLayoutFace,
  type MeshLayoutFace,
} from "@gridfinity-studio/gridfinity";
import type { Shape3D } from "replicad";
import {
  cadBoundsMm,
  formatCadError,
  importCadSolid,
  offsetSolidDetailed,
  type CadImportKind,
} from "../opencascade/importCad.js";
import { MESH_CUT_Z_SWEEP_STEP_MM } from "./meshBooleanCavity.js";

export type CadAssetBytes = Record<string, ArrayBuffer>;

function assetKind(
  document: StudioDocument,
  assetId: string,
): CadImportKind | null {
  const asset = document.assets.find((a) => a.id === assetId);
  if (!asset) {
    return null;
  }
  if (asset.kind === "stl" || asset.kind === "step") {
    return asset.kind;
  }
  const mime = (asset.mimeType ?? "").toLowerCase();
  if (mime.includes("step") || mime.includes("stp")) {
    return "step";
  }
  if (mime.includes("stl")) {
    return "stl";
  }
  const uri = asset.uri.toLowerCase();
  if (uri.endsWith(".step") || uri.endsWith(".stp")) {
    return "step";
  }
  if (uri.endsWith(".stl")) {
    return "stl";
  }
  return null;
}

/**
 * Place an imported solid so its XY center sits at the layout transform and
 * half its height sits below the cavity opening (half-bury cutout).
 */
export function placeMeshCutter(
  shape: Shape3D,
  transform: Transform2D,
  cavityTopZ: number,
  layoutFace?: MeshLayoutFace,
  embedFraction = MESH_EMBED_FRACTION,
  extraBurialMm = 0,
): Shape3D {
  const bounds = cadBoundsMm(shape);
  let placed = shape.translate(-bounds.min.x, -bounds.min.y, -bounds.min.z);
  placed = placed.translate(-bounds.sizeX / 2, -bounds.sizeY / 2, 0);
  const pre = meshFacePreRotation(layoutFace);
  if (pre) {
    placed = placed.rotate(pre.angleDeg, [0, 0, 0], pre.axis);
    const after = cadBoundsMm(placed);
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
  const height = cadBoundsMm(placed).sizeZ;
  const frac = Math.min(1, Math.max(0.05, embedFraction));
  const buryExtra = Math.max(0, extraBurialMm);
  const zLift = cavityTopZ + 1 - height * frac - buryExtra;
  return placed.translate(
    transform.translation.x,
    transform.translation.y,
    zLift,
  );
}

/**
 * Subtract `placed` from `body`, then keep translating the cutter +Z by
 * {@link MESH_CUT_Z_SWEEP_STEP_MM} and cutting until the cutter's bottom is
 * above `stopAboveZ` — same clearance sweep as STL Manifold cavities.
 */
export function cutSolidWithZSweep(
  body: Shape3D,
  placed: Shape3D,
  stopAboveZ: number,
  cut: (current: Shape3D, cutter: Shape3D, stepIndex: number) => Shape3D,
  stepMm = MESH_CUT_Z_SWEEP_STEP_MM,
): { body: Shape3D; steps: number } {
  const step = Math.max(1e-3, stepMm);
  let cutter = placed;
  let current = body;
  let steps = 0;
  const startMinZ = cadBoundsMm(cutter).min.z;
  const maxSteps = Math.max(
    1,
    Math.ceil((stopAboveZ - startMinZ) / step) + 3,
  );

  current = cut(current, cutter, 1);
  steps += 1;

  while (cadBoundsMm(cutter).min.z <= stopAboveZ && steps < maxSteps) {
    cutter = cutter.translate(0, 0, step);
    steps += 1;
    current = cut(current, cutter, steps);
  }

  return { body: current, steps };
}

export type MeshCutterBuildResult = {
  cutters: Shape3D[];
  diagnostics: Array<{ message: string; severity: "error" | "warning" }>;
};

/**
 * Legacy B-rep cutter builder for 3D STEP tools.
 * Production 3D STL and STEP cavities use Manifold mesh booleans + Z-sweep
 * in {@link cutBinWithStlMeshes}. The studio kernel does not call this.
 */
export async function buildMeshCutters(
  document: StudioDocument,
  cavityTopZ: number,
  assetBytes: CadAssetBytes | undefined,
): Promise<MeshCutterBuildResult> {
  const diagnostics: MeshCutterBuildResult["diagnostics"] = [];
  const cutters: Shape3D[] = [];
  const arrangement = document.arrangements[0];
  const binShell = document.features.find((f) => f.kind === "binShell");
  const extraBurialMm = Math.max(
    0,
    binShell && binShell.kind === "binShell" ? (binShell.pocketOffsetMm ?? 0) : 0,
  );

  for (const tool of document.tools) {
    if (!isMeshTool(tool) || !tool.sourceAssetId) {
      continue;
    }
    const kind = assetKind(document, tool.sourceAssetId);
    if (!kind) {
      diagnostics.push({
        message: `Mesh tool "${tool.name}" has no STL/STEP asset`,
        severity: "error",
      });
      continue;
    }
    // STL cavities use Manifold mesh booleans in {@link cutBinWithStlMeshes}.
    // 2D mode uses silhouette pockets instead of a solid cutter.
    if (kind === "stl" || normalizeMeshCutoutMode(tool.meshCutoutMode) === "2d") {
      continue;
    }
    const asset = document.assets.find((a) => a.id === tool.sourceAssetId);
    const key = asset?.uri ?? tool.sourceAssetId;
    const bytes = assetBytes?.[key] ?? assetBytes?.[tool.sourceAssetId];
    if (!bytes) {
      diagnostics.push({
        message: `Missing CAD bytes for "${tool.name}"`,
        severity: "error",
      });
      continue;
    }
    const placement =
      arrangement?.placements.find((p) => p.toolId === tool.id)?.transform ??
      tool.transform;
    const clearance = Math.max(0, tool.clearanceMm ?? 0);
    const face = normalizeMeshLayoutFace(tool.meshLayoutFace);

    try {
      let shape = await importCadSolid(bytes, kind);
      const offset = offsetSolidDetailed(shape, clearance);
      shape = offset.shape;
      if (offset.method === "aabb-scale") {
        diagnostics.push({
          message: `STEP "${tool.name}" used AABB scale fallback for ${clearance.toFixed(2)} mm clearance (grew ${offset.growthMm.x.toFixed(2)} × ${offset.growthMm.y.toFixed(2)} × ${offset.growthMm.z.toFixed(2)} mm).`,
          severity: "warning",
        });
      }
      cutters.push(
        placeMeshCutter(
          shape,
          placement,
          cavityTopZ,
          face,
          MESH_EMBED_FRACTION,
          extraBurialMm,
        ),
      );
    } catch (error) {
      diagnostics.push({
        message: `Failed to build mesh cavity for "${tool.name}": ${formatCadError(error)}`,
        severity: "error",
      });
    }
  }

  return { cutters, diagnostics };
}

export function documentHasMeshTools(document: StudioDocument): boolean {
  return document.tools.some((tool) => isMeshTool(tool));
}
