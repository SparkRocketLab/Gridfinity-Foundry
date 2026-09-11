import type { Shape3D } from "replicad";

export function asSolid(shape: unknown): Shape3D {
  const candidate = shape as Shape3D;
  if (typeof candidate?.fuse !== "function" || typeof candidate?.cut !== "function") {
    throw new Error("OpenCascade did not return a solid");
  }
  return candidate;
}
