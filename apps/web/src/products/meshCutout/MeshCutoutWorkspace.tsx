import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DocumentSession,
  addMeshToolCommand,
  binShellFeature,
  defaultMeshToolName,
  setMeshLayoutFaceCommand,
  setToolTransformCommand,
  type Command,
} from "@gridfinity-studio/app-core";
import {
  createEmptyDocument,
  createEntityId,
  findLayoutBoundsIssues,
  type MeshLayoutFace,
  type StudioDocument,
  type Vec2,
} from "@gridfinity-studio/document";
import { insertExportFilename } from "@gridfinity-studio/exporters";
import {
  INSERT_POCKET_DEPTH_DEFAULT_MM,
  INSERT_POCKET_OFFSET_DEFAULT_MM,
  DEFAULT_INSERT_BUILD_PLATE_MM,
  buildBinShellFeature,
  footprintMm,
  insertHeightFromPocketing,
  isMeshTool,
  maxPocketDepthMm,
  normalizeMeshLayoutFace,
  stackingLipTaperWidthMm,
  traceOffsetMm,
} from "@gridfinity-studio/gridfinity";
import { createStudioGeometryKernel } from "../../geometry/createKernel";
import { GeometryExportDialog } from "../../studio/ExportDialog";
import type { ProductWorkspaceProps } from "../../studio/types";
import { useGeometryPipeline } from "../../studio/useGeometryPipeline";
import { CadUploadGate } from "./CadUploadGate";
import { MeshCutoutLayoutDock } from "./MeshCutoutLayoutDock";
import { MeshCutoutOrientDock } from "./MeshCutoutOrientDock";
import { MeshCutoutOrientView } from "./MeshCutoutOrientView";
import { MeshCutoutPreviewDock } from "./MeshCutoutPreviewDock";
import type { MeshCutoutMode } from "./MeshCutoutWorkflowTabs";
import { cadImportKind, isLikelyCadFile, pickCadFile } from "./pickCadFile";
import { measureStlBounds } from "./measureStlBounds";
import {
  sampleStlVertices,
  sampleTrianglePositions,
  silhouetteOrFootprint,
  stlTrianglePositions,
  type Vec3,
} from "./meshSilhouette";
import { LayoutCanvas } from "../inserts/LayoutCanvas";
import { InsertPreview } from "../inserts/InsertPreview";
import { issueToolIds } from "../inserts/insertIssues";
import { useDesignSave } from "../../persist/useDesignSave";
import { LIBRARY_SCHEMA_VERSION } from "../../persist/projectStore";
import { readPreviewColors } from "../../persist/preferences";

function createInitialMeshSession(
  saved: StudioDocument | undefined,
  plate: { widthMm: number; depthMm: number },
): DocumentSession {
  if (saved) {
    return new DocumentSession(saved);
  }
  const doc = createEmptyDocument({ title: "3D Cutout" });
  const { heightUnits } = insertHeightFromPocketing({
    pocketDepthMm: INSERT_POCKET_DEPTH_DEFAULT_MM,
    pocketOffsetMm: INSERT_POCKET_OFFSET_DEFAULT_MM,
  });
  const bin = buildBinShellFeature({
    id: "mesh-bin",
    unitsX: 1,
    unitsY: 1,
    heightUnits,
    lipDesign: "default",
    magnets: false,
    pocketOffsetMm: INSERT_POCKET_OFFSET_DEFAULT_MM,
    splitToBuildPlate: false,
    buildPlateWidthMm: plate.widthMm,
    buildPlateDepthMm: plate.depthMm,
  });
  return new DocumentSession({
    ...doc,
    features: [bin],
    arrangements: [
      {
        id: "mesh-layout",
        name: "Layout",
        targetFeatureId: bin.id,
        placements: [],
        clearanceMm: traceOffsetMm("small"),
      },
    ],
  });
}

function cadBlobs(
  document: StudioDocument,
  assetBytes: Record<string, ArrayBuffer>,
): Map<string, Blob> {
  const blobs = new Map<string, Blob>();
  for (const asset of document.assets) {
    const bytes = assetBytes[asset.uri] ?? assetBytes[asset.id];
    if (!bytes) {
      continue;
    }
    blobs.set(
      asset.uri,
      new Blob([bytes], { type: asset.mimeType || "application/octet-stream" }),
    );
  }
  return blobs;
}

export function MeshCutoutWorkspace({
  lengthUnit,
  onChromeChange,
  active,
  saved,
  buildPlateMm,
  onSaveError,
}: ProductWorkspaceProps) {
  const plate = buildPlateMm ?? {
    widthMm: DEFAULT_INSERT_BUILD_PLATE_MM,
    depthMm: DEFAULT_INSERT_BUILD_PLATE_MM,
  };
  const session = useMemo(
    () => createInitialMeshSession(saved?.project.document, plate),
    // This workspace remounts when a different design is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const measureKernel = useMemo(() => createStudioGeometryKernel(), []);
  const [doc, setDoc] = useState(session.Document);
  const [mode, setMode] = useState<MeshCutoutMode>(
    session.Document.tools.some((tool) => isMeshTool(tool)) ? "layout" : "upload",
  );
  const [selectedToolId, setSelectedToolId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [assetBytes, setAssetBytes] = useState<Record<string, ArrayBuffer>>({});
  const previewColors = readPreviewColors();
  const [binColor, setBinColor] = useState(previewColors.baseColor);
  const [insertColor, setInsertColor] = useState(previewColors.insertColor);
  const [meshVertices, setMeshVertices] = useState<Vec3[] | null>(null);
  const [meshPositions, setMeshPositions] = useState<Float32Array | null>(null);
  const [pendingOrient, setPendingOrient] = useState<{
    face: MeshLayoutFace;
    silhouette: Vec2[];
  } | null>(null);
  const pendingOrientRef = useRef(pendingOrient);
  pendingOrientRef.current = pendingOrient;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const bin = binShellFeature(doc);
  const meshTools = doc.tools.filter((t) => isMeshTool(t));
  const hasModel = meshTools.length > 0;
  const clearanceMm =
    doc.arrangements[0]?.clearanceMm ?? traceOffsetMm("small");
  const pocketOffset =
    bin?.pocketOffsetMm ?? INSERT_POCKET_OFFSET_DEFAULT_MM;
  const meshTool = meshTools[0] ?? null;
  const selectedFace = meshTool
    ? normalizeMeshLayoutFace(meshTool.meshLayoutFace)
    : null;

  const insertHeight = useMemo(() => {
    const pocketOffsetMm =
      bin?.pocketOffsetMm ?? INSERT_POCKET_OFFSET_DEFAULT_MM;
    return insertHeightFromPocketing(
      {
        pocketDepthMm: maxPocketDepthMm(
          meshTools,
          INSERT_POCKET_DEPTH_DEFAULT_MM,
        ),
        pocketOffsetMm,
      },
      doc.gridfinity,
    );
  }, [bin?.pocketOffsetMm, doc.gridfinity, meshTools]);

  const outer = bin
    ? footprintMm(bin.unitsX, bin.unitsY, doc.gridfinity)
    : { widthMm: 0, depthMm: 0 };

  const layoutIssueIds = useMemo(() => {
    if (!bin) {
      return new Set<string>();
    }
    return issueToolIds(
      findLayoutBoundsIssues(
        doc.tools,
        footprintMm(bin.unitsX, bin.unitsY, doc.gridfinity),
        bin.lipDesign === "default" ? stackingLipTaperWidthMm() : 0,
      ),
    );
  }, [bin, doc.gridfinity, doc.tools]);

  const pipeline = useGeometryPipeline({
    doc,
    kind: "meshCutout",
    enabled: active && mode === "preview" && hasModel,
    assetBytes,
    filename: (_evaluation, format) => {
      const feature = binShellFeature(doc);
      if (!feature) {
        if (format === "bambu-3mf") {
          return "mesh-cutout-bambu.3mf";
        }
        if (format === "prusa-3mf") {
          return "mesh-cutout-prusa.3mf";
        }
        if (format === "solidcraft") {
          return "mesh-cutout.sc";
        }
        return format === "step" ? "mesh-cutout.step" : "mesh-cutout.stl";
      }
      return insertExportFilename(
        feature.unitsX,
        feature.unitsY,
        feature.heightUnits,
        format,
      );
    },
    colors: { baseColor: binColor, insertColor },
  });

  const dispatch = useCallback(
    (command: Command, options?: { coalesce?: boolean }) => {
      setDoc(session.dispatch(command, options));
    },
    [session],
  );

  const loadCadFile = useCallback(
    async (file: File) => {
      setError(null);
      if (!isLikelyCadFile(file)) {
        setError("Please upload an STL or STEP file.");
        return;
      }
      const kind = cadImportKind(file);
      if (!kind) {
        setError("Could not determine file type. Use .stl, .step, or .stp.");
        return;
      }
      setStatus("Reading model…");
      try {
        const buffer = await file.arrayBuffer();
        setStatus("Measuring model…");
        let bounds: { sizeX: number; sizeY: number; sizeZ: number };
        let vertices: Vec3[] | null = null;
        let positions: Float32Array | null = null;

        if (kind === "stl") {
          // Raw mesh only — cavity subtracts the placed STL directly.
          bounds = measureStlBounds(buffer);
          vertices = sampleStlVertices(buffer);
          positions = stlTrianglePositions(buffer);
        } else {
          if (!measureKernel.measureCad) {
            throw new Error("Geometry worker is required to measure STEP files");
          }
          setStatus("Importing STEP preview…");
          const measured = await measureKernel.measureCad(buffer, kind);
          bounds = {
            sizeX: measured.sizeX,
            sizeY: measured.sizeY,
            sizeZ: measured.sizeZ,
          };
          positions =
            measured.trianglePositions &&
            measured.trianglePositions.length >= 9
              ? measured.trianglePositions
              : null;
          vertices = positions ? sampleTrianglePositions(positions) : null;
        }

        const assetId = createEntityId("cad");
        const uri = `cad://${assetId}/${file.name}`;
        const toolName = defaultMeshToolName(doc.tools, file.name);
        const bottomSilhouette = silhouetteOrFootprint(
          vertices,
          "bottom",
          bounds,
          positions,
        );
        dispatch(
          addMeshToolCommand({
            asset: {
              id: assetId,
              kind,
              uri,
              mimeType: file.type || undefined,
            },
            bounds: {
              sizeX: bounds.sizeX,
              sizeY: bounds.sizeY,
              sizeZ: bounds.sizeZ,
            },
            name: toolName,
            clearanceMm,
            layoutFace: "bottom",
            cutoutMode: "3d",
            silhouettePoints: bottomSilhouette,
          }),
        );
        setAssetBytes({ [uri]: buffer, [assetId]: buffer });
        setMeshVertices(vertices);
        setMeshPositions(positions);
        setPendingOrient({ face: "bottom", silhouette: bottomSilhouette });
        setSelectedToolId(null);
        setMode("orient");
        setStatus(null);
      } catch (err) {
        setStatus(null);
        setError(
          err instanceof Error ? err.message : "Failed to load CAD file",
        );
      }
    },
    [clearanceMm, dispatch, doc.tools, measureKernel],
  );

  const openCadPicker = useCallback(() => {
    void pickCadFile().then((file) => {
      if (file) {
        void loadCadFile(file);
      }
    });
  }, [loadCadFile]);

  const selectOrientFace = useCallback(
    (face: MeshLayoutFace, silhouette: Vec2[]) => {
      setPendingOrient({ face, silhouette });
    },
    [],
  );

  const commitPendingOrient = useCallback(() => {
    const pending = pendingOrientRef.current;
    if (!pending) {
      return;
    }
    dispatch(
      setMeshLayoutFaceCommand({
        face: pending.face,
        silhouettePoints: pending.silhouette,
      }),
    );
  }, [dispatch]);

  const goMode = useCallback(
    (next: MeshCutoutMode) => {
      if (modeRef.current === "orient" && next !== "orient") {
        commitPendingOrient();
      }
      setMode(next);
    },
    [commitPendingOrient],
  );

  const confirmOrientFace = useCallback(() => {
    commitPendingOrient();
    setMode("layout");
  }, [commitPendingOrient]);

  useEffect(() => {
    const incoming = saved?.blobs;
    if (!incoming || incoming.size === 0) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const bytes: Record<string, ArrayBuffer> = {};
      for (const [uri, blob] of incoming) {
        const buffer = await blob.arrayBuffer();
        bytes[uri] = buffer;
        const asset = session.Document.assets.find((item) => item.uri === uri);
        if (asset) {
          bytes[asset.id] = buffer;
        }
      }
      if (cancelled) {
        return;
      }
      setAssetBytes(bytes);
      const asset =
        session.Document.assets.find(
          (item) => item.kind === "stl" || item.kind === "step",
        ) ?? null;
      const buffer = asset ? bytes[asset.uri] : undefined;
      if (!asset || !buffer) {
        return;
      }
      if (asset.kind === "stl") {
        setMeshVertices(sampleStlVertices(buffer));
        setMeshPositions(stlTrianglePositions(buffer));
        return;
      }
      if (!measureKernel.measureCad) {
        return;
      }
      try {
        const measured = await measureKernel.measureCad(buffer, "step");
        if (cancelled) {
          return;
        }
        const positions =
          measured.trianglePositions && measured.trianglePositions.length >= 9
            ? measured.trianglePositions
            : null;
        setMeshPositions(positions);
        setMeshVertices(positions ? sampleTrianglePositions(positions) : null);
      } catch (error) {
        if (!cancelled) {
          setError(
            error instanceof Error ? error.message : "Could not open the saved model",
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // Restore CAD bytes once for this mounted design.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveDesign = useDesignSave({
    initial: saved
      ? { id: saved.project.id, title: saved.project.title }
      : null,
    buildProject: (id, title) => ({
      id,
      librarySchemaVersion: LIBRARY_SCHEMA_VERSION,
      product: "meshCutout",
      title,
      updatedAt: new Date().toISOString(),
      document: {
        ...doc,
        meta: { ...doc.meta, title, updatedAt: new Date().toISOString() },
      },
    }),
    getBlobs: () => cadBlobs(doc, assetBytes),
    onError: onSaveError,
  });

  useEffect(() => {
    if (!active) {
      return;
    }
    onChromeChange({
      canUndo: session.CanUndo,
      canRedo: session.CanRedo,
      canExport: pipeline.canExport,
      exportFormats: ["stl", "step", "bambu-3mf", "prusa-3mf", "solidcraft"],
      showExport: hasModel,
      showHistory: hasModel,
      projectTitle: doc.meta.title,
      onSaveDesign: async (title) => {
        const stored = await saveDesign(title);
        if (stored && stored.title !== session.Document.meta.title) {
          setDoc(session.rename(stored.title));
        }
      },
      onUndo: () => setDoc(session.undo()),
      onRedo: () => setDoc(session.redo()),
      onExport: (format) => {
        if (
          format !== "stl" &&
          format !== "step" &&
          format !== "bambu-3mf" &&
          format !== "prusa-3mf" &&
          format !== "solidcraft"
        ) {
          return;
        }
        void pipeline.download(format);
      },
      meshWorkflow: hasModel
        ? {
            mode,
            canPreview: hasModel,
            canOrient: hasModel,
            onGoUpload: () => goMode("upload"),
            onGoOrient: () => goMode("orient"),
            onGoLayout: () => goMode("layout"),
            onGoPreview: () => goMode("preview"),
          }
        : undefined,
    });
  }, [
    active,
    doc.meta.title,
    goMode,
    hasModel,
    mode,
    onChromeChange,
    pipeline.canExport,
    pipeline.download,
    session.CanUndo,
    session.CanRedo,
  ]);

  useEffect(() => {
    if (!selectedToolId && meshTools[0]) {
      setSelectedToolId(meshTools[0].id);
    }
  }, [meshTools, selectedToolId]);

  if (!hasModel || mode === "upload") {
    return (
      <CadUploadGate
        onBrowse={openCadPicker}
        onFile={(file) => {
          void loadCadFile(file);
        }}
        status={status}
        error={error}
      />
    );
  }

  return (
    <>
      <div className="workspace">
        <aside className="dock">
          {mode === "orient" ? (
            <MeshCutoutOrientDock
              selectedFace={pendingOrient?.face ?? selectedFace}
              modelName={meshTool?.name ?? null}
              canContinue={Boolean(pendingOrient ?? selectedFace)}
              onContinue={confirmOrientFace}
            />
          ) : null}
          {mode === "layout" && bin ? (
            <MeshCutoutLayoutDock
              bin={bin}
              tools={doc.tools}
              lengthUnit={lengthUnit}
              clearanceMm={clearanceMm}
              pocketOffset={pocketOffset}
              insertHeight={insertHeight}
              selectedToolId={selectedToolId}
              dispatch={dispatch}
              onSelectTool={setSelectedToolId}
              onReplaceModel={() => {
                goMode("upload");
                setError(null);
              }}
              onReorient={() => goMode("orient")}
            />
          ) : null}
          {mode === "preview" ? (
            <MeshCutoutPreviewDock
              binColor={binColor}
              insertColor={insertColor}
              busy={pipeline.busy}
              meshProgress={pipeline.meshProgress}
              solidProgress={pipeline.solidProgress}
              error={pipeline.error ?? error}
              diagnostics={pipeline.evaluation?.diagnostics ?? []}
              modelName={meshTool?.name ?? null}
              binLabel={
                bin
                  ? `${bin.unitsX}×${bin.unitsY}×${bin.heightUnits.toFixed(1)}u`
                  : null
              }
              hasMesh={Boolean(pipeline.evaluation?.meshPreview.length)}
              onBinColorChange={setBinColor}
              onInsertColorChange={setInsertColor}
            />
          ) : null}
        </aside>
        <main className="stage">
          {mode === "orient" && meshTool?.meshBoundsMm ? (
            <div className="canvas-stage mesh-orient-stage">
              <MeshCutoutOrientView
                vertices={meshVertices}
                meshPositions={meshPositions}
                bounds={meshTool.meshBoundsMm}
                selectedFace={pendingOrient?.face ?? selectedFace}
                onSelectFace={selectOrientFace}
              />
            </div>
          ) : null}
          {mode === "layout" && bin ? (
            <div className="canvas-stage">
              <LayoutCanvas
                widthMm={outer.widthMm}
                depthMm={outer.depthMm}
                unitsX={bin.unitsX}
                unitsY={bin.unitsY}
                lipInsetMm={
                  bin.lipDesign === "default" ? stackingLipTaperWidthMm() : 0
                }
                tools={doc.tools}
                selectedToolId={selectedToolId}
                issueToolIds={layoutIssueIds}
                onSelect={setSelectedToolId}
                onMove={(toolId, transform) => {
                  dispatch(setToolTransformCommand(toolId, transform), {
                    coalesce: true,
                  });
                }}
              />
            </div>
          ) : null}
          {mode === "preview" ? (
            <div className="canvas-stage">
              <InsertPreview
                meshes={pipeline.evaluation?.meshPreview ?? []}
                binColor={binColor}
                insertColor={insertColor}
                generating={
                  pipeline.busy &&
                  !pipeline.evaluation?.meshPreview.length
                }
                generatingLabel={
                  pipeline.meshProgress?.label ?? "Generating model…"
                }
              />
            </div>
          ) : null}
        </main>
      </div>
      <GeometryExportDialog
        exportUi={pipeline.exportUi}
        onDismiss={pipeline.dismissExport}
      />
    </>
  );
}
