import type { Shape3D } from "replicad";
import type { BuiltMesh } from "../baseplate/meshBuilder.js";

export function tessellateShape(
  shape: Shape3D,
  options?: { tolerance?: number; angularTolerance?: number },
): BuiltMesh {
  const mesh = shape.mesh({
    tolerance: options?.tolerance ?? 0.15,
    angularTolerance: options?.angularTolerance ?? 0.35,
  });
  return {
    positions: new Float32Array(mesh.vertices),
    normals: new Float32Array(mesh.normals),
    indices: Uint32Array.from(mesh.triangles),
  };
}

export async function stepBytesFromShape(shape: Shape3D): Promise<Uint8Array> {
  const blob = shape.blobSTEP();
  return new Uint8Array(await blob.arrayBuffer());
}
