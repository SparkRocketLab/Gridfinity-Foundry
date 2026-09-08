import { BaseplateViewport } from "../../geometry/BaseplateViewport";
import type { MeshPreview } from "@gridfinity-studio/geometry";

export function InsertPreview({ meshes }: { meshes: MeshPreview[] }) {
  return <BaseplateViewport meshes={meshes} />;
}
