import { useEffect, useMemo, useState } from "react";
import {
  DocumentSession,
  binShellFeature,
  deleteToolCommand,
  prepareInsertLayoutCommand,
  setToolNameCommand,
  setTopTextContentCommand,
} from "@gridfinity-studio/app-core";
import {
  createEmptyDocument,
  findLayoutBoundsIssues,
  type StudioDocument,
  findLayoutOutlineIssues,
  findTraceOutlineIssues,
  toolInWorldSpace,
} from "@gridfinity-studio/document";
import { insertExportFilename } from "@gridfinity-studio/exporters";
import { lipSidesForSegment } from "@gridfinity-studio/geometry";
import {
  INSERT_POCKET_DEPTH_DEFAULT_MM,
  INSERT_POCKET_OFFSET_DEFAULT_MM,
  DEFAULT_INSERT_BUILD_PLATE_MM,
  buildBinShellFeature,
  footprintMm,
  insertHeightFromPocketing,
  isBuiltinShape,
  isLayoutAccessory,
  isTopText,
  maxPocketDepthMm,
  splitBaseplatePlan,
  stackingLipTaperWidthMm,
  traceOffsetLevelFromMm,
  traceOffsetMm,
} from "@gridfinity-studio/gridfinity";
import { useDesignSave } from "../../persist/useDesignSave";
import { LIBRARY_SCHEMA_VERSION } from "../../persist/projectStore";
import { readPreviewColors } from "../../persist/preferences";
import { GeometryExportDialog } from "../../studio/ExportDialog";
import type { ProductWorkspaceProps } from "../../studio/types";
import { useGeometryPipeline } from "../../studio/useGeometryPipeline";
import { formatLength } from "../../units";
import { InsertLayoutDock } from "./InsertLayoutDock";
import { InsertPhotoDock } from "./InsertPhotoDock";
import { InsertPreview } from "./InsertPreview";
import { InsertPreviewDock } from "./InsertPreviewDock";
import {
  issueToolIds,
  isBoundsWarning,
  outlineIssueMessage,
} from "./insertIssues";
import { LayoutCanvas } from "./LayoutCanvas";
import { PhotoCanvas } from "./PhotoCanvas";
import { PhotoUploadGate } from "./PhotoUploadGate";
import type { InsertMode } from "./InsertWorkflowTabs";
import { useInsertLayoutSession } from "./useInsertLayoutSession";
import { useInsertPhotoSession } from "./useInsertPhotoSession";
import { traceVerticesLengthMm } from "./insertPhotoMath";

function createInitialInsertSession(
  saved: StudioDocument | undefined,
  plate: { widthMm: number; depthMm: number },
): DocumentSession {
  if (saved) {
    return new DocumentSession(saved);
  }
  const doc = createEmptyDocument({ title: "Cutout" });
  const { heightUnits } = insertHeightFromPocketing({
    pocketDepthMm: INSERT_POCKET_DEPTH_DEFAULT_MM,
    pocketOffsetMm: INSERT_POCKET_OFFSET_DEFAULT_MM,
  });
  const bin = buildBinShellFeature({
    id: "insert-bin",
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
        id: "insert-layout",
        name: "Layout",
        targetFeatureId: bin.id,
        placements: [],
        clearanceMm: traceOffsetMm("small"),
      },
    ],
  });
}

export function InsertWorkspace({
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
    () => createInitialInsertSession(saved?.project.document, plate),
    // This workspace remounts when a different design is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [doc, setDoc] = useState(session.Document);
  const [mode, setMode] = useState<InsertMode>(
    session.Document.tools.length > 0 ? "layout" : "photo",
  );
  const [selectedToolId, setSelectedToolId] = useState<string | null>(null);
  const defaultDepth = INSERT_POCKET_DEPTH_DEFAULT_MM;
  const [error, setError] = useState<string | null>(null);
  const previewColors = readPreviewColors();
  const [binColor, setBinColor] = useState(previewColors.baseColor);
  const [insertColor, setInsertColor] = useState(previewColors.insertColor);

  const bin = binShellFeature(doc);
  const outer = bin
    ? footprintMm(bin.unitsX, bin.unitsY, doc.gridfinity)
    : { widthMm: 0, depthMm: 0 };
  const layoutSplitTiles = useMemo(() => {
    if (!bin || !bin.splitToBuildPlate) {
      return [];
    }
    const plan = splitBaseplatePlan({
      unitsX: bin.unitsX,
      unitsY: bin.unitsY,
      buildPlateWidthMm:
        bin.buildPlateWidthMm ?? DEFAULT_INSERT_BUILD_PLATE_MM,
      buildPlateDepthMm:
        bin.buildPlateDepthMm ?? DEFAULT_INSERT_BUILD_PLATE_MM,
      splitToBuildPlate: true,
      profile: doc.gridfinity,
    });
    if (plan.segments.length <= 1) {
      return [];
    }
    const pitch = doc.gridfinity.gridSizeMm;
    // Label north-first (visual top), then west→east — matches the mockup.
    const ordered = [...plan.segments].sort(
      (a, b) => b.tileRow - a.tileRow || a.tileCol - b.tileCol,
    );
    const total = ordered.length;
    return ordered.map((segment, index) => {
      const minX = segment.originCol * pitch;
      const minY = segment.originRow * pitch;
      const maxX =
        segment.originCol + segment.unitsX >= plan.totalUnitsX
          ? outer.widthMm
          : (segment.originCol + segment.unitsX) * pitch;
      const maxY =
        segment.originRow + segment.unitsY >= plan.totalUnitsY
          ? outer.depthMm
          : (segment.originRow + segment.unitsY) * pitch;
      return {
        minX,
        minY,
        maxX,
        maxY,
        label: `${index + 1} of ${total}`,
        lipSides: lipSidesForSegment(plan, segment),
      };
    });
  }, [bin, doc.gridfinity, outer.widthMm, outer.depthMm]);
  const arrangement =
    doc.arrangements.find((a) => a.id === "insert-layout") ??
    doc.arrangements[0];
  const traceOffset = arrangement?.clearanceMm ?? traceOffsetMm("small");
  const traceLevel = traceOffsetLevelFromMm(traceOffset);
  const layoutPocketDepth = maxPocketDepthMm(
    doc.tools.filter((tool) => !isLayoutAccessory(tool)),
    defaultDepth,
  );
  const pocketDepth = layoutPocketDepth;
  const pocketOffset = bin
    ? (bin.pocketOffsetMm ?? INSERT_POCKET_OFFSET_DEFAULT_MM)
    : INSERT_POCKET_OFFSET_DEFAULT_MM;
  const insertHeight = insertHeightFromPocketing(
    {
      pocketDepthMm: maxPocketDepthMm(doc.tools, defaultDepth),
      pocketOffsetMm: pocketOffset,
    },
    doc.gridfinity,
  );
  const photoTools = useMemo(
    () => doc.tools.filter((tool) => !isBuiltinShape(tool)),
    [doc.tools],
  );
  const layoutTools = useMemo(
    () => doc.tools.map((tool) => toolInWorldSpace(tool, doc.calibrations)),
    [doc.tools, doc.calibrations],
  );
  const traceIssues = useMemo(
    () => findTraceOutlineIssues(photoTools),
    [photoTools],
  );
  const traceIssueIds = useMemo(
    () => issueToolIds(traceIssues),
    [traceIssues],
  );
  const layoutIssues = useMemo(() => {
    const collisions = findLayoutOutlineIssues(layoutTools);
    if (!bin || outer.widthMm <= 0) {
      return collisions;
    }
    const lipInset =
      bin.lipDesign === "default" ? stackingLipTaperWidthMm() : 0;
    return [
      ...collisions,
      ...findLayoutBoundsIssues(layoutTools, outer, lipInset),
    ];
  }, [layoutTools, bin, outer]);
  const layoutCollisionIds = useMemo(
    () =>
      issueToolIds(layoutIssues.filter((issue) => !isBoundsWarning(issue))),
    [layoutIssues],
  );
  const layoutWarnIds = useMemo(
    () =>
      issueToolIds(layoutIssues.filter((issue) => isBoundsWarning(issue))),
    [layoutIssues],
  );

  const pipeline = useGeometryPipeline({
    doc,
    kind: "insert",
    enabled: active && mode === "preview" && layoutIssues.length === 0,
    filename: (_evaluation, format) =>
      insertExportFilename(
        bin?.unitsX ?? 1,
        bin?.unitsY ?? 1,
        bin?.heightUnits ?? 1,
        format,
      ),
    splitZip: (evaluation) =>
      evaluation.meshPreview.filter((m) => m.role === "insert").length > 1,
    colors: { baseColor: binColor, insertColor },
  });

  const dispatch = (
    command: Parameters<DocumentSession["dispatch"]>[0],
    options?: { coalesce?: boolean },
  ) => {
    const next = session.dispatch(command, options);
    setDoc(next);
    return next;
  };

  const photo = useInsertPhotoSession({
    session,
    doc,
    dispatch,
    mode,
    setMode,
    selectedToolId,
    setSelectedToolId,
    defaultDepth,
    traceOffset,
    active,
    setError,
  });

  const layout = useInsertLayoutSession({
    session,
    doc,
    dispatch,
    setDoc,
    mode,
    selectedToolId,
    setSelectedToolId,
    setSelectedVertex: photo.setSelectedVertex,
    layoutPocketDepth,
    bin,
    active,
  });
  const selected = layout.selected;
  const knownLengthMm = useMemo(() => {
    if (!photo.measuringLength || photo.selectedVertices.length !== 2) {
      return null;
    }
    const [a, b] = photo.selectedVertices;
    const tool = photoTools.find((item) => item.id === a!.toolId);
    if (!tool || !b) {
      return null;
    }
    return traceVerticesLengthMm(tool, a!, b, photo.calibration);
  }, [photo.selectedVertices, photo.calibration, photoTools, photo.measuringLength]);

  useEffect(() => {
    if (!saved?.blobs.size) {
      return;
    }
    void photo.adoptStoredBlobs(saved.blobs);
    // Restore the photo once for this mounted design.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveDesign = useDesignSave({
    initial: saved
      ? { id: saved.project.id, title: saved.project.title }
      : null,
    buildProject: (id, title) => ({
      id,
      librarySchemaVersion: LIBRARY_SCHEMA_VERSION,
      product: "inserts",
      title,
      updatedAt: new Date().toISOString(),
      document: {
        ...doc,
        meta: { ...doc.meta, title, updatedAt: new Date().toISOString() },
      },
    }),
    getBlobs: () => photo.blobs.current,
    onError: onSaveError,
  });

  const undo = () => {
    const next = session.undo();
    setDoc(next);
    photo.syncPaperCornersFromDoc(next);
  };
  const redo = () => {
    const next = session.redo();
    setDoc(next);
    photo.syncPaperCornersFromDoc(next);
  };

  const download = async (
    format: "stl" | "step" | "bambu-3mf" | "prusa-3mf" | "solidcraft",
  ) => {
    if (layoutIssues.length > 0) {
      setError(outlineIssueMessage(layoutIssues[0]!, "layout"));
      return;
    }
    await pipeline.download(format);
  };

  const goToTrace = () => {
    setMode("photo");
  };

  const goToLayout = () => {
    if (doc.tools.length === 0) {
      setError("Trace at least one tool before layout");
      photo.setTraceStatus("Trace a tool on the photo first");
      setMode("photo");
      return;
    }
    if (traceIssues.length > 0) {
      setError(outlineIssueMessage(traceIssues[0]!, "trace"));
      setMode("photo");
      return;
    }
    setError(null);
    if (mode === "photo") {
      dispatch(
        prepareInsertLayoutCommand({
          arrangementId: "insert-layout",
          clearanceMm: traceOffset,
        }),
      );
    }
    setMode("layout");
  };

  const goToPreview = () => {
    if (doc.tools.length === 0) {
      setError("Trace at least one tool before preview");
      setMode("photo");
      return;
    }
    if (traceIssues.length > 0) {
      setError(outlineIssueMessage(traceIssues[0]!, "trace"));
      setMode("photo");
      return;
    }
    setError(null);
    if (mode === "photo") {
      dispatch(
        prepareInsertLayoutCommand({
          arrangementId: "insert-layout",
          clearanceMm: traceOffset,
        }),
      );
    }
    setMode("preview");
  };

  const renameTool = (toolId: string, name: string) => {
    const tool = doc.tools.find((t) => t.id === toolId);
    if (tool && isTopText(tool)) {
      dispatch(setTopTextContentCommand(toolId, name), { coalesce: true });
      return;
    }
    dispatch(setToolNameCommand(toolId, name), { coalesce: true });
  };

  useEffect(() => {
    if (!active) {
      return;
    }
    onChromeChange({
      canUndo: session.CanUndo,
      canRedo: session.CanRedo,
      canExport:
        Boolean(photo.photoUrl) &&
        mode === "preview" &&
        pipeline.canExport &&
        layoutIssues.length === 0,
      exportFormats: ["stl", "step", "bambu-3mf", "prusa-3mf", "solidcraft"],
      showExport: Boolean(photo.photoUrl) && mode === "preview",
      showHistory: Boolean(photo.photoUrl),
      projectTitle: doc.meta.title,
      onSaveDesign: async (title) => {
        const stored = await saveDesign(title);
        if (stored && stored.title !== session.Document.meta.title) {
          setDoc(session.rename(stored.title));
        }
      },
      onUndo: undo,
      onRedo: redo,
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
        void download(format);
      },
      insertWorkflow: photo.photoUrl
        ? {
            mode,
            canPreview: doc.tools.length > 0,
            onGoTrace: goToTrace,
            onGoLayout: goToLayout,
            onGoPreview: goToPreview,
          }
        : undefined,
    });
  }, [
    active,
    doc.meta.title,
    doc.tools.length,
    pipeline.canExport,
    layoutIssues.length,
    mode,
    onChromeChange,
    photo.photoUrl,
    session.CanUndo,
    session.CanRedo,
  ]);

  return (
    <>
      {!photo.photoUrl ? (
        <PhotoUploadGate
          onBrowse={photo.openPhotoPicker}
          onFile={(file) => {
            void photo.onPhotoFile(file);
          }}
          status={photo.traceStatus}
          error={error}
        />
      ) : (
        <div className="workspace">
          <aside className="dock">
            {mode === "photo" ? (
              <InsertPhotoDock
                paper={photo.paper}
                action={photo.action}
                hasPhoto={Boolean(photo.photo)}
                hasCalibration={Boolean(photo.calibration)}
                hasPaperCorners={Boolean(photo.paperImageCorners)}
                photoTools={photoTools}
                selectedToolId={selectedToolId}
                selected={selected}
                selectedVertex={photo.selectedVertex}
                selectedVertices={photo.selectedVertices}
                measuringLength={photo.measuringLength}
                knownLengthMm={knownLengthMm}
                hasScaleSegment={Boolean(photo.calibration?.scaleSegment)}
                lengthUnit={lengthUnit}
                traceIssueIds={traceIssueIds}
                traceIssues={traceIssues}
                pendingPoints={photo.pendingPoints}
                error={error}
                traceStatus={photo.traceStatus}
                onPaperChange={photo.onPaperChange}
                onFocusPaperEdit={photo.focusPaperEdit}
                onFocusToolEdit={photo.focusToolEdit}
                onFindTools={photo.runFindTools}
                onAddTool={photo.onAddTool}
                onRenameTool={renameTool}
                onDeleteToolPoint={photo.deleteToolPoint}
                onDeleteTool={(toolId) => {
                  dispatch(deleteToolCommand(toolId));
                  setSelectedToolId(null);
                  photo.setSelectedVertex(null);
                  photo.cancelMeasureLength();
                }}
                onSetKnownLength={photo.setKnownLength}
                onClearKnownLength={photo.clearKnownLength}
                onStartMeasureLength={photo.startMeasureLength}
                onCancelMeasureLength={photo.cancelMeasureLength}
              />
            ) : null}
            {mode === "layout" && bin ? (
              <InsertLayoutDock
                bin={bin}
                gridfinity={doc.gridfinity}
                tools={layoutTools}
                lengthUnit={lengthUnit}
                pocketDepth={pocketDepth}
                pocketOffset={pocketOffset}
                insertHeight={insertHeight}
                traceLevel={traceLevel}
                traceOffset={traceOffset}
                layoutIssues={layoutIssues}
                layoutCollisionIds={layoutCollisionIds}
                layoutWarnIds={layoutWarnIds}
                selectedToolId={selectedToolId}
                selected={selected}
                drawingNotch={layout.drawingNotch}
                editingNotch={layout.editingNotch}
                editingPocketShape={layout.editingPocketShape}
                editingTopText={layout.editingTopText}
                topTextInputRef={layout.topTextInputRef}
                dispatch={dispatch}
                onSelectTool={setSelectedToolId}
                onRenameTool={renameTool}
                onAddPocketShape={layout.addPocketShape}
                onAddFingerNotch={layout.addFingerNotch}
                onAddTopText={layout.addTopText}
                onCancelNotchDraw={layout.cancelNotchDraw}
                onSetNotchDiameter={layout.setEditingNotchDiameter}
                onSetNotchDepth={layout.setEditingNotchDepth}
                onRotateSelected={layout.rotateSelected}
                onDeleteSelected={() => {
                  if (!selected) {
                    return;
                  }
                  dispatch(deleteToolCommand(selected.id));
                  layout.clearSelectionAfterDelete();
                }}
              />
            ) : null}
            {mode === "preview" ? (
              <InsertPreviewDock
                binColor={binColor}
                insertColor={insertColor}
                busy={pipeline.busy}
                layoutIssues={layoutIssues}
                diagnostics={pipeline.evaluation?.diagnostics ?? []}
                error={error ?? pipeline.error}
                onBinColorChange={setBinColor}
                onInsertColorChange={setInsertColor}
              />
            ) : null}
          </aside>

          <main className="stage">
            {mode === "photo" ? (
              <div className="canvas-stage">
                {photo.photoUrl ? (
                  <PhotoCanvas
                    imageUrl={photo.photoUrl}
                    imageWidth={photo.photo?.widthPx ?? photo.imageSize.w}
                    imageHeight={photo.photo?.heightPx ?? photo.imageSize.h}
                    tools={photoTools}
                    selectedToolId={selectedToolId}
                    issueToolIds={traceIssueIds}
                    calibration={photo.calibration}
                    action={photo.action}
                    pendingPoints={photo.pendingPoints}
                    paperQuad={photo.paperImageCorners}
                    imageSource={photo.photoSource}
                    onImageClick={photo.onImageClick}
                    onPointDrag={photo.onPointDrag}
                    onPointDragEnd={photo.onPointDragEnd}
                    onPointDelete={photo.deleteToolPoint}
                    onPointSelect={photo.onSelectVertex}
                    selectedVertices={photo.selectedVertices}
                    measuringLength={photo.measuringLength}
                    dimensionLabel={
                      knownLengthMm != null
                        ? formatLength(knownLengthMm, lengthUnit)
                        : null
                    }
                    onPaperCornerDrag={photo.onPaperCornerDrag}
                    onPaperCornerDragEnd={photo.onPaperCornerDragEnd}
                  />
                ) : (
                  <div className="empty-stage">
                    <p>
                      Upload a top-down photo of tools on paper to start
                      tracing.
                    </p>
                  </div>
                )}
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
                    bin.lipDesign === "default"
                      ? stackingLipTaperWidthMm()
                      : 0
                  }
                  splitTiles={layoutSplitTiles}
                  tools={layoutTools}
                  selectedToolId={selectedToolId}
                  issueToolIds={layoutCollisionIds}
                  warnToolIds={layoutWarnIds}
                  drawing={layout.drawingNotch}
                  previewOutline={layout.notchPreview}
                  handles={layout.notchHandles}
                  photoAssetId={photo.photo?.id ?? null}
                  photoUrl={photo.photoUrl}
                  photoSource={photo.photoSource}
                  photoWidth={photo.photo?.widthPx ?? photo.imageSize.w}
                  photoHeight={photo.photo?.heightPx ?? photo.imageSize.h}
                  calibration={photo.calibration}
                  onSelect={setSelectedToolId}
                  onMove={layout.onMove}
                  onMoveEnd={layout.onMoveEnd}
                  onDrawStart={layout.onDrawStart}
                  onDrawMove={layout.onDrawMove}
                  onDrawEnd={layout.finishNotchDraw}
                  onDrawCancel={layout.cancelNotchDraw}
                  onHandleMove={layout.onHandleMove}
                  onHandleMoveEnd={layout.onHandleMoveEnd}
                />
              </div>
            ) : null}
            {mode === "preview" ? (
              <div className="canvas-stage">
                <InsertPreview
                  meshes={pipeline.evaluation?.meshPreview ?? []}
                  binColor={binColor}
                  insertColor={insertColor}
                />
              </div>
            ) : null}
          </main>
        </div>
      )}
      <input
        ref={photo.fileRef}
        type="file"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void photo.onPhotoFile(file);
          }
          e.target.value = "";
        }}
      />
      <GeometryExportDialog
        exportUi={pipeline.exportUi}
        onDismiss={pipeline.dismissExport}
      />
    </>
  );
}
