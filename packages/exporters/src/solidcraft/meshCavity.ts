import type { StudioDocument } from "@gridfinity-studio/document";
import {
  MESH_EMBED_FRACTION,
  isMeshTool,
  meshBoundsForLayoutFace,
  meshFacePreRotation,
  normalizeMeshCutoutMode,
  normalizeMeshLayoutFace,
} from "@gridfinity-studio/gridfinity";
import { lengthExpr, type SolidCraftBuilder } from "./document.js";
import {
  encodeScMesh,
  meshBlobPath,
  meshBounds,
  parseStl,
  stepBlobPath,
} from "./meshBlob.js";
import {
  assetBytesFor,
  placementFor,
  type BinConfig,
  type BinShell,
} from "./translate.js";
import type { SolidCraftWriteOptions } from "./types.js";

/** Matches Foundry discrete Z-sweep step. */
const MESH_CUT_Z_SWEEP_STEP_MM = 0.5;

function identity(): number[][] {
  return [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];
}

function multiply(a: number[][], b: number[][]): number[][] {
  const out = identity();
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      out[r]![c] =
        a[r]![0]! * b[0]![c]! +
        a[r]![1]! * b[1]![c]! +
        a[r]![2]! * b[2]![c]! +
        a[r]![3]! * b[3]![c]!;
    }
  }
  return out;
}

function translation(x: number, y: number, z: number): number[][] {
  return [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [x, y, z, 1],
  ];
}

function rotationAxisAngle(
  axis: [number, number, number],
  angleDeg: number,
): number[][] {
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const [x, y, z] = axis;
  const t = 1 - c;
  return [
    [t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0],
    [t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0],
    [t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0],
    [0, 0, 0, 1],
  ];
}

function mirrorYz(): number[][] {
  return [
    [-1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];
}

function applyPoint(
  matrix: number[][],
  point: [number, number, number],
): [number, number, number] {
  const [x, y, z] = point;
  return [
    matrix[0]![0]! * x + matrix[0]![1]! * y + matrix[0]![2]! * z + matrix[3]![0]!,
    matrix[1]![0]! * x + matrix[1]![1]! * y + matrix[1]![2]! * z + matrix[3]![1]!,
    matrix[2]![0]! * x + matrix[2]![1]! * y + matrix[2]![2]! * z + matrix[3]![2]!,
  ];
}

function recenterAfterOrient(
  transform: number[][],
  min: [number, number, number],
  size: [number, number, number],
): number[][] {
  const corners: Array<[number, number, number]> = [];
  for (const x of [min[0], min[0] + size[0]]) {
    for (const y of [min[1], min[1] + size[1]]) {
      for (const z of [min[2], min[2] + size[2]]) {
        corners.push(applyPoint(transform, [x, y, z]));
      }
    }
  }
  const xs = corners.map((point) => point[0]);
  const ys = corners.map((point) => point[1]);
  const zs = corners.map((point) => point[2]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const minZ = Math.min(...zs);
  return multiply(
    translation(-(minX + maxX) / 2, -(minY + maxY) / 2, -minZ),
    transform,
  );
}

export function appendMeshCavities(
  builder: SolidCraftBuilder,
  document: StudioDocument,
  feature: BinShell,
  config: BinConfig,
  options: SolidCraftWriteOptions,
): void {
  const tools = document.tools.filter(
    (tool) =>
      isMeshTool(tool) && normalizeMeshCutoutMode(tool.meshCutoutMode) === "3d",
  );
  if (tools.length === 0) {
    return;
  }
  builder.doc.components ??= [];
  builder.doc.occurrences ??= [];
  builder.doc.next_component_color_index ??= 0;

  tools.forEach((tool, toolIndex) => {
    const n = toolIndex + 1;
    const asset = assetBytesFor(document, tool, options.assetBytes);
    if (!asset) {
      throw new Error(
        `3D cavity “${tool.name}” needs the imported STL or STEP bytes`,
      );
    }
    const placement = placementFor(document, feature.id, tool);
    const clearance = Math.max(0, tool.clearanceMm ?? 0);
    builder.addParam(`Clearance${n}`, lengthExpr(clearance), "mm");
    builder.addParam(`Place${n}X`, lengthExpr(placement.translation.x), "mm");
    builder.addParam(`Place${n}Y`, lengthExpr(placement.translation.y), "mm");
    builder.addParam(`Place${n}Rot`, `${placement.rotationDeg}`, "");

    const bodyName = asset.file.replace(/\.[^.]+$/, "") || `Cutter${n}`;
    let sizeZ = tool.meshBoundsMm?.sizeZ ?? 10;
    let min: [number, number, number] = [0, 0, 0];
    let size: [number, number, number] = [
      tool.meshBoundsMm?.sizeX ?? 10,
      tool.meshBoundsMm?.sizeY ?? 10,
      sizeZ,
    ];

    const componentId = (builder.doc.next_id ?? 1) + 1000 + toolIndex * 10;
    const occurrenceId = componentId + 1;
    const featureId = builder.takeFeatureId();
    builder.doc.next_id = Math.max(builder.doc.next_id ?? 1, occurrenceId + 1);

    if (asset.kind === "stl") {
      const mesh = parseStl(asset.bytes);
      const bounds = meshBounds(mesh);
      min = bounds.min;
      size = bounds.size;
      sizeZ = bounds.size[2];
      const blob = encodeScMesh(mesh);
      const path = meshBlobPath(blob);
      builder.addBlob(path, blob);
      builder.doc.features.push({
        id: featureId,
        name: `CutterMesh${n}`,
        type: "mesh_import",
        suppressed: false,
        component: componentId,
        made_component: componentId,
        file: asset.file,
        body_names: [bodyName],
        meshes: [
          {
            mesh_blob: path,
            name: bodyName,
            positions: [],
            triangles: [],
          },
        ],
      });
    } else {
      const path = stepBlobPath(asset.bytes);
      builder.addBlob(path, asset.bytes);
      builder.doc.features.push({
        id: featureId,
        name: `CutterStep${n}`,
        type: "import",
        suppressed: false,
        component: componentId,
        made_component: componentId,
        file: asset.file,
        body_names: [bodyName],
        step: "",
        step_blob: path,
      });
    }

    builder.doc.components!.push({
      id: componentId,
      identification_color_index: builder.doc.next_component_color_index ?? 0,
      name: `Cutter${n}`,
      parent: 0,
    });
    builder.doc.next_component_color_index =
      (builder.doc.next_component_color_index ?? 0) + 1;

    const layout = meshBoundsForLayoutFace(
      { sizeX: size[0], sizeY: size[1], sizeZ },
      tool.meshLayoutFace,
    );
    let transform = translation(-min[0], -min[1], -min[2]);
    transform = multiply(translation(-size[0] / 2, -size[1] / 2, 0), transform);
    const pre = meshFacePreRotation(normalizeMeshLayoutFace(tool.meshLayoutFace));
    if (pre) {
      transform = multiply(rotationAxisAngle(pre.axis, pre.angleDeg), transform);
      transform = recenterAfterOrient(transform, min, size);
    }
    if (placement.mirrored) {
      transform = multiply(mirrorYz(), transform);
    }
    if (Math.abs(placement.rotationDeg) > 1e-6) {
      transform = multiply(
        rotationAxisAngle([0, 0, 1], placement.rotationDeg),
        transform,
      );
    }
    const height = layout.sizeZ;
    const frac = Math.min(1, Math.max(0.05, MESH_EMBED_FRACTION));
    const zLift =
      config.cavityTopMm +
      config.lipRaiseMm +
      1 -
      height * frac -
      Math.max(0, feature.pocketOffsetMm ?? 0);
    builder.addParam(`Place${n}Z`, lengthExpr(zLift), "mm");
    const placed = multiply(
      translation(placement.translation.x, placement.translation.y, zLift),
      transform,
    );

    builder.doc.occurrences!.push({
      component: componentId,
      grounded: true,
      id: occurrenceId,
      name: `Cutter${n}:1`,
      parent: 0,
      transform: placed,
      expressed_moves: [
        {
          at: [placed[3]![0]!, placed[3]![1]!, placed[3]![2]!],
          grounded_ok: true,
          translate: [
            `Place${n}X + ${placed[3]![0]! - placement.translation.x} mm`,
            `Place${n}Y + ${placed[3]![1]! - placement.translation.y} mm`,
            `Place${n}Z + ${placed[3]![2]! - zLift} mm`,
          ],
        },
      ],
    });

    if (asset.kind === "stl") {
      builder.addFeature({
        name: `CutterConvert${n}`,
        type: "mesh_convert",
        body: bodyName,
        body_names: [bodyName],
        component: componentId,
        repair: true,
        tolerance: "0.05 mm",
      });
    }

    const startMinZ = zLift;
    const sweepLength =
      Math.max(0, config.cavityTopMm + config.lipRaiseMm - startMinZ) +
      MESH_CUT_Z_SWEEP_STEP_MM;
    const steps = Math.max(
      1,
      Math.ceil(sweepLength / MESH_CUT_Z_SWEEP_STEP_MM),
    );
    builder.addFeature({
      name: `CavityCut${n}`,
      type: "combine",
      target: "Bin",
      tools: [bodyName],
      operation: "cut",
      keep_tools: steps > 1,
      offset: clearance > 0 ? `Clearance${n}` : "0 mm",
      offset_edges: "round",
    });
    for (let step = 1; step < steps; step += 1) {
      const sweepName = `${bodyName}Sweep${step}`;
      builder.addFeature({
        name: `CavitySweepMove${n}_${step}`,
        type: "move",
        bodies: [bodyName],
        copy: true,
        translate: [
          "0 mm",
          "0 mm",
          `${step * MESH_CUT_Z_SWEEP_STEP_MM} mm`,
        ],
        body_names: [sweepName],
        requested_body_names: [sweepName],
      });
      builder.addFeature({
        name: `CavitySweep${n}_${step}`,
        type: "combine",
        target: "Bin",
        tools: [sweepName],
        operation: "cut",
        keep_tools: false,
        offset: clearance > 0 ? `Clearance${n}` : "0 mm",
        offset_edges: "round",
      });
    }
    if (steps > 1) {
      builder.addFeature({
        name: `CavityCutKeep${n}`,
        type: "combine",
        target: "Bin",
        tools: [bodyName],
        operation: "cut",
        keep_tools: false,
        offset: "0 mm",
      });
    }
  });
}
