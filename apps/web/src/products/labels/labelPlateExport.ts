import {
  buildLabelPlateMesh,
  ensureLabelPlateFont,
  type LabelPlateContent,
  type MeshPreview,
} from "@gridfinity-studio/geometry";
import { exportMeshesStlBundle } from "@gridfinity-studio/exporters";
import {
  labelExportFilename,
  type LabelContent,
} from "@gridfinity-studio/labels";
import { qrMatrixFor } from "./labelRender";

function toPlateContent(content: LabelContent): LabelPlateContent {
  return {
    title: content.title,
    subtitle: content.subtitle,
    note: content.note,
    qr: content.qr ? qrMatrixFor(content.qr) : null,
    alongMm: content.widthMm,
    depthMm: content.heightMm,
    thicknessMm: content.thicknessMm ?? 1.2,
    cornerRadiusMm: content.cornerRadiusMm ?? 1.2,
  };
}

function meshPreviewFromBuilt(
  built: { positions: Float32Array; normals: Float32Array; indices: Uint32Array },
  label: string,
): MeshPreview {
  return {
    positions: built.positions,
    normals: built.normals,
    indices: built.indices,
    id: label,
    label,
    role: "bin",
  };
}

export async function labelsToStlExport(contents: LabelContent[]): Promise<{
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
}> {
  if (contents.length === 0) {
    throw new Error("No labels to export");
  }
  await ensureLabelPlateFont();

  const meshes: MeshPreview[] = contents.map((content, index) => {
    const built = buildLabelPlateMesh(toPlateContent(content));
    const baseName = labelExportFilename(content)
      .replace(/\.stl$/i, "")
      .replace(/[^a-zA-Z0-9._-]+/g, "-");
    return meshPreviewFromBuilt(
      built,
      contents.length > 1 ? `${baseName}-${index + 1}` : baseName,
    );
  });

  const filename =
    contents.length === 1
      ? labelExportFilename(contents[0]!, 1)
      : labelExportFilename(contents[0]!, contents.length).replace(
          /\.stl$/i,
          ".zip",
        );

  const result = exportMeshesStlBundle(meshes, { filename });
  return {
    bytes: result.bytes,
    filename: result.filename,
    mimeType: result.mimeType,
  };
}
