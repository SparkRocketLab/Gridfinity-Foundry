import { useMemo } from "react";
import { BaseplateViewport } from "../../geometry/BaseplateViewport";
import type { MeshPreview } from "@gridfinity-studio/geometry";
import {
  DEFAULT_BIN_COLOR,
  DEFAULT_INSERT_COLOR,
  colorInsertMeshes,
} from "./colorInsertMeshes";

export function InsertPreview({
  meshes,
  binColor = DEFAULT_BIN_COLOR,
  insertColor = DEFAULT_INSERT_COLOR,
}: {
  meshes: MeshPreview[];
  binColor?: string;
  insertColor?: string;
}) {
  const colored = useMemo(
    () => colorInsertMeshes(meshes, { binColor, insertColor }),
    [meshes, binColor, insertColor],
  );
  return <BaseplateViewport meshes={colored} />;
}
