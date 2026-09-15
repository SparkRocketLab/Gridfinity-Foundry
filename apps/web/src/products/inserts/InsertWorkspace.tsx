import { useEffect, useMemo, useRef, useState } from "react";
import {
  DocumentSession,
  autosizeInsertBinCommand,
  deleteToolCommand,
  prepareInsertLayoutCommand,
  setAllToolsPocketDepthCommand,
  setInsertCustomGridCommand,
  setInsertCustomGridSizeCommand,
  setInsertGridSizeMmCommand,
  setInsertGridUnitsCommand,
  setInsertPocketOffsetCommand,
  setInsertLipDesignCommand,
  setInsertSplitToBuildPlateCommand,
  setInsertBuildPlateSizeCommand,
  setToolNameCommand,
  setToolOutlinesCommand,
  setToolTransformCommand,
  setTraceOffsetCommand,
  syncCavitiesCommand,
  upsertAssetCommand,
  upsertCalibrationCommand,
  upsertToolCommand,
  addInsertShapeCommand,
  addInsertTopTextCommand,
  setFingerNotchSlotCommand,
  setFingerNotchDiameterCommand,
  setFingerNotchDepthCommand,
  setPocketShapeSizeCommand,
  setPocketShapeDepthCommand,
  setTopTextContentCommand,
  setTopTextSizeCommand,
} from "@gridfinity-studio/app-core";
import {
  createEmptyDocument,
  createEntityId,
  findLayoutBoundsIssues,
  findLayoutOutlineIssues,
  findTraceOutlineIssues,
  applyTransform2D,
  identityTransform2D,
  insertPointOnNearestOutline,
  invertTransform2D,
  migratePhotoToolsToImageSpace,
  removeOutlinePoint,
  toolInWorldSpace,
  LIP_DESIGNS,
  type Calibration,
  type Polygon,
  type Tool,
  type ToolOutlineIssue,
  type Transform2D,
  type Vec2,
} from "@gridfinity-studio/document";
import { insertExportFilename, exportModel } from "@gridfinity-studio/exporters";
import {
  isEvaluationCancelled,
  lipSidesForSegment,
  type EvaluationResult,
} from "@gridfinity-studio/geometry";
import {
  INSERT_POCKET_DEPTH_DEFAULT_MM,
  INSERT_POCKET_OFFSET_DEFAULT_MM,
  DEFAULT_INSERT_BUILD_PLATE_MM,
  FINGER_NOTCH_DIAMETER_MM,
  FINGER_NOTCH_DIAMETER_MIN_MM,
  FINGER_NOTCH_DIAMETER_MAX_MM,
  POCKET_SHAPE_SIZE_DEFAULT_MM,
  POCKET_SHAPE_SIZE_MIN_MM,
  POCKET_SHAPE_SIZE_MAX_MM,
  TOP_TEXT_SIZE_DEFAULT_MM,
  TOP_TEXT_SIZE_MIN_MM,
  TOP_TEXT_SIZE_MAX_MM,
  TRACE_OFFSET_LEVELS,
  buildBinShellFeature,
  clampFingerNotchDiameterMm,
  clampPocketShapeSizeMm,
  clampTopTextSizeMm,
  clampUnitCount,
  fingerNotchByMovingEnd,
  fingerNotchDepthMm,
  fingerNotchDiameterMm,
  fingerNotchEndLocals,
  fingerNotchFromSegment,
  fingerNotchLengthMm,
  fingerNotchPoints,
  footprintMm,
  insertHeightFromPocketing,
  isBuiltinShape,
  isBuiltinPocketShape,
  isLayoutAccessory,
  isTopText,
  isTopTextFontReady,
  ensureTopTextMetricsFont,
  maxPocketDepthMm,
  pocketDepthFromProfile,
  pocketShapeSizeFromOutline,
  splitBaseplatePlan,
  stackingLipTaperWidthMm,
  traceOffsetLevelFromMm,
  traceOffsetMm,
  type FingerNotchEnd,
  type PocketShapeKind,
} from "@gridfinity-studio/gridfinity";
import {
  applyHomography,
  computeHomography,
  createVisionBackend,
  detectPaperCorners,
  detectToolsOnPaper,
  clampPointToImage,
  paperPreset,
  paperWorldCorners,
  type PaperPresetId,
} from "@gridfinity-studio/vision";
import { createStudioGeometryKernel } from "../../geometry/createKernel";
import { saveProject } from "../../persist/projectStore";
import {
  ExportDialog,
  createExportUi,
  exportDialogTitle,
  holdCompletedExport,
  triggerBrowserDownload,
  waitForPaint,
  type ExportUiState,
} from "../../studio/ExportDialog";
import type { ProductWorkspaceProps } from "../../studio/types";
import { NumericField } from "../../studio/DraftNumericField";
import {
  displayToMm,
  lengthBound,
  lengthLabel,
  lengthStep,
  mmToDisplay,
} from "../../units";
import { InsertPreview } from "./InsertPreview";
import {
  DEFAULT_BIN_COLOR,
  DEFAULT_INSERT_COLOR,
} from "./colorInsertMeshes";
import { LayoutCanvas } from "./LayoutCanvas";
import { PhotoCanvas, type PhotoAction } from "./PhotoCanvas";
import { PhotoUploadGate } from "./PhotoUploadGate";
import { PocketStackTip } from "./PocketStackTip";
import { decodePhotoFile, isHeicFile, rasterizeForVision, closePhotoSource } from "./decodePhoto";
import { configurePhotoFileInput, isLikelyPhotoFile } from "./pickPhotoFile";

type InsertMode = "photo" | "layout" | "preview";

function createInitialInsertSession(): DocumentSession {
  const doc = createEmptyDocument({ title: "Insert" });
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
    buildPlateWidthMm: DEFAULT_INSERT_BUILD_PLATE_MM,
    buildPlateDepthMm: DEFAULT_INSERT_BUILD_PLATE_MM,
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

function worldFromImage(pt: Vec2, calibration?: Calibration): Vec2 {
  if (calibration?.homography && calibration.homography.length >= 9) {
    return applyHomography(calibration.homography, pt);
  }
  return pt;
}

function photoEditPoint(
  tool: Tool,
  imagePt: Vec2,
  calibration?: Calibration,
): Vec2 {
  if (tool.outlineSpace === "image") {
    return imagePt;
  }
  return invertTransform2D(worldFromImage(imagePt, calibration), tool.transform);
}

function outlineIssueMessage(
  issue: ToolOutlineIssue,
  stage: "trace" | "layout",
): string {
  if (issue.kind === "self-intersection") {
    return `${issue.name} trace crosses itself. Drag the points so the outline does not cross.`;
  }
  if (issue.kind === "out-of-bin") {
    return `${issue.name} is outside the bin. Drag it back onto the grid or auto-place.`;
  }
  if (issue.kind === "under-lip") {
    return `${issue.name} is under the stacking lip. Move it inside the dashed border or auto-place.`;
  }
  if (issue.aId === issue.bId) {
    return `${issue.aName} has overlapping outlines. Edit the traces so they do not overlap.`;
  }
  if (stage === "trace") {
    return `${issue.aName} overlaps ${issue.bName}. Move or edit the traces so they do not overlap.`;
  }
  return `${issue.aName} overlaps ${issue.bName}. Move them apart or use a smaller trace offset.`;
}

function issueToolIds(issues: ToolOutlineIssue[]): Set<string> {
  const ids = new Set<string>();
  for (const issue of issues) {
    if (
      issue.kind === "self-intersection" ||
      issue.kind === "out-of-bin" ||
      issue.kind === "under-lip"
    ) {
      ids.add(issue.toolId);
    } else {
      ids.add(issue.aId);
      ids.add(issue.bId);
    }
  }
  return ids;
}

function isBoundsWarning(issue: ToolOutlineIssue): boolean {
  return issue.kind === "out-of-bin" || issue.kind === "under-lip";
}

function issuePrimaryToolId(issue: ToolOutlineIssue): string {
  if (issue.kind === "overlap") {
    return issue.aId;
  }
  return issue.toolId;
}

export function InsertWorkspace({
  lengthUnit,
  onChromeChange,
  active,
}: ProductWorkspaceProps) {
  const session = useMemo(() => createInitialInsertSession(), []);
  const kernel = useMemo(() => createStudioGeometryKernel(), []);
  const vision = useMemo(() => createVisionBackend(), []);
  const blobUrls = useRef(new Map<string, string>());
  const blobs = useRef(new Map<string, Blob>());
  const fileRef = useRef<HTMLInputElement>(null);
  const [doc, setDoc] = useState(session.Document);
  const [mode, setMode] = useState<InsertMode>("photo");
  const [action, setAction] = useState<PhotoAction>("select");
  const [paper, setPaper] = useState<PaperPresetId>("letter");
  const [pendingPoints, setPendingPoints] = useState<Vec2[]>([]);
  const [selectedToolId, setSelectedToolId] = useState<string | null>(null);
  const defaultDepth = INSERT_POCKET_DEPTH_DEFAULT_MM;
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportUi, setExportUi] = useState<ExportUiState | null>(null);
  const exportingRef = useRef(false);
  const topTextInputRef = useRef<HTMLInputElement>(null);
  const focusTopTextRef = useRef(false);
  const [traceStatus, setTraceStatus] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState({ w: 800, h: 600 });
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [paperImageCorners, setPaperImageCorners] = useState<Vec2[] | null>(
    null,
  );
  const paperImageCornersRef = useRef<Vec2[] | null>(null);
  paperImageCornersRef.current = paperImageCorners;
  const [photoSource, setPhotoSource] = useState<CanvasImageSource | null>(null);
  const photoSourceRef = useRef<CanvasImageSource | null>(null);
  const detectGen = useRef(0);
  const pointDragRef = useRef(false);
  const layoutDragRef = useRef(false);
  const notchDrawStartRef = useRef<Vec2 | null>(null);
  const [drawingNotch, setDrawingNotch] = useState(false);
  const [drawPreview, setDrawPreview] = useState<{ a: Vec2; b: Vec2 } | null>(
    null,
  );
  const [binColor, setBinColor] = useState(DEFAULT_BIN_COLOR);
  const [insertColor, setInsertColor] = useState(DEFAULT_INSERT_COLOR);
  const [notchDraft, setNotchDraft] = useState<{
    diameterMm: number;
    depthMm: number;
  } | null>(null);
  const cancelNotchDraw = () => {
    notchDrawStartRef.current = null;
    setDrawPreview(null);
    setDrawingNotch(false);
    setNotchDraft(null);
  };
  const [selectedVertex, setSelectedVertex] = useState<{
    toolId: string;
    outlineIndex: number;
    pointIndex: number;
  } | null>(null);

  const unit = lengthLabel(lengthUnit);
  const bin = doc.features.find((f) => f.kind === "binShell");
  const photo = doc.assets.find((a) => a.kind === "photo");
  const photoUrl = photo ? blobUrls.current.get(photo.uri) ?? null : null;
  const calibration = photo
    ? doc.calibrations.find((c) => c.assetId === photo.id)
    : undefined;
  const outer =
    bin?.kind === "binShell"
      ? footprintMm(bin.unitsX, bin.unitsY, doc.gridfinity)
      : { widthMm: 0, depthMm: 0 };
  const layoutSplitTiles = useMemo(() => {
    if (!bin || bin.kind !== "binShell" || !bin.splitToBuildPlate) {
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
    doc.arrangements.find((a) => a.id === "insert-layout") ?? doc.arrangements[0];
  const traceOffset = arrangement?.clearanceMm ?? traceOffsetMm("small");
  const traceLevel = traceOffsetLevelFromMm(traceOffset);
  const layoutPocketDepth = maxPocketDepthMm(
    doc.tools.filter((tool) => !isLayoutAccessory(tool)),
    defaultDepth,
  );
  const pocketDepth = layoutPocketDepth;
  const pocketOffset =
    bin?.kind === "binShell"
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
    if (!bin || bin.kind !== "binShell" || outer.widthMm <= 0) {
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

  const dispatch = (
    command: Parameters<DocumentSession["dispatch"]>[0],
    options?: { coalesce?: boolean },
  ) => {
    const next = session.dispatch(command, options);
    setDoc(next);
    return next;
  };

  const syncUiFromDoc = (next: typeof doc) => {
    setDoc(next);
    const photoAsset = next.assets.find((a) => a.kind === "photo");
    const cal = photoAsset
      ? next.calibrations.find((c) => c.assetId === photoAsset.id)
      : undefined;
    setPaperImageCorners(
      cal?.imageCorners && cal.imageCorners.length === 4
        ? cal.imageCorners.map((p) => ({ x: p.x, y: p.y }))
        : null,
    );
  };

  const replacePhotoSource = (next: CanvasImageSource | null) => {
    closePhotoSource(photoSourceRef.current);
    photoSourceRef.current = next;
    setPhotoSource(next);
  };

  useEffect(() => {
    return () => closePhotoSource(photoSourceRef.current);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (isTopTextFontReady()) {
        return;
      }
      try {
        const response = await fetch("/fonts/Overpass-Regular.ttf");
        if (!response.ok) {
          return;
        }
        await ensureTopTextMetricsFont(await response.arrayBuffer());
        if (cancelled) {
          return;
        }
        // Rebuild outlines with real glyph metrics once the font is warm.
        for (const tool of session.Document.tools) {
          if (!isTopText(tool)) {
            continue;
          }
          const sizeMm =
            tool.topText?.sizeMm ?? TOP_TEXT_SIZE_DEFAULT_MM;
          session.dispatch(setTopTextSizeCommand(tool.id, sizeMm));
        }
        setDoc(session.Document);
      } catch {
        // Approximate bounds remain until the font loads.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session]);

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    void kernel
      .evaluate(doc)
      .then((result) => {
        if (!cancelled) {
          setEvaluation(result);
          setBusy(false);
        }
      })
      .catch((err: unknown) => {
        if (cancelled || isEvaluationCancelled(err)) {
          return;
        }
        setError(err instanceof Error ? err.message : "Evaluation failed");
        setBusy(false);
      });
    return () => {
      cancelled = true;
      kernel.cancel?.();
    };
  }, [doc, kernel]);

  useEffect(() => {
    if (!active) {
      return;
    }
    const handle = window.setTimeout(() => {
      void saveProject(
        {
          id: doc.id,
          product: "inserts",
          title: doc.meta.title,
          updatedAt: doc.meta.updatedAt,
          document: doc,
        },
        blobs.current,
      ).then(() => setSaveNotice("Saved"));
    }, 800);
    return () => window.clearTimeout(handle);
  }, [doc, active]);

  const undo = () => syncUiFromDoc(session.undo());
  const redo = () => syncUiFromDoc(session.redo());

  const download = async (format: "stl" | "step") => {
    if (layoutIssues.length > 0) {
      setError(outlineIssueMessage(layoutIssues[0]!, "layout"));
      return;
    }
    if (!evaluation || !bin || bin.kind !== "binShell" || exportingRef.current) {
      return;
    }
    exportingRef.current = true;
    setExportUi(createExportUi("insert", format));
    await waitForPaint();
    try {
      setExportUi((current) =>
        current
          ? { ...current, description: "Writing the file…", fraction: 0.55 }
          : current,
      );
      const file = await exportModel(evaluation, format, {
        filename: insertExportFilename(bin.unitsX, bin.unitsY, bin.heightUnits, format),
        splitZip:
          evaluation.meshPreview.filter((m) => m.role === "insert").length > 1,
      });
      setExportUi((current) =>
        current
          ? { ...current, description: "Starting download…", fraction: 1 }
          : current,
      );
      triggerBrowserDownload(file);
      await holdCompletedExport();
      setExportUi(null);
      exportingRef.current = false;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Export failed";
      setExportUi((current) =>
        current
          ? { ...current, error: message }
          : { ...createExportUi("insert", format), error: message },
      );
    }
  };

  const dismissExport = () => {
    exportingRef.current = false;
    setExportUi(null);
  };

  const openPhotoPicker = () => {
    const input = fileRef.current;
    if (!input) {
      return;
    }
    configurePhotoFileInput(input);
    input.click();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!active || mode !== "photo") {
        return;
      }
      if (event.key === "n" || event.key === "N" || event.key === "Enter") {
        if ((event.target as HTMLElement | null)?.tagName === "INPUT") {
          return;
        }
        event.preventDefault();
        setAction("add-tool");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, mode]);

  const onPhotoFile = async (file: File) => {
    if (!isLikelyPhotoFile(file)) {
      setError("Choose a JPEG, PNG, or HEIC photo.");
      setTraceStatus(null);
      return;
    }
    setError(null);
    setTraceStatus(
      isHeicFile(file) ? "Converting HEIC photo…" : "Loading photo…",
    );
    const gen = ++detectGen.current;
    try {
      const decoded = await decodePhotoFile(file);
      if (detectGen.current !== gen) {
        closePhotoSource(decoded.source);
        URL.revokeObjectURL(decoded.objectUrl);
        return;
      }
      const uri = createEntityId("photo");
      blobs.current.set(uri, decoded.blob);
      blobUrls.current.set(uri, decoded.objectUrl);
      replacePhotoSource(decoded.source);
      setImageSize({ w: decoded.width, h: decoded.height });
      dispatch(
        upsertAssetCommand({
          id: uri,
          kind: "photo",
          uri,
          mimeType: decoded.mimeType,
          widthPx: decoded.width,
          heightPx: decoded.height,
        }),
      );
      setMode("photo");
      setPaperImageCorners(null);
      setPendingPoints([]);
      setAction("select");
      setTraceStatus("Finding paper…");

      const finishManual = () => {
        if (detectGen.current !== gen) {
          return;
        }
        setAction("calibrate-paper");
        setPendingPoints([]);
        setTraceStatus(
          "Could not find the page — click the four corners, starting bottom-left",
        );
      };

      const runDetect = () => {
        if (detectGen.current !== gen) {
          return;
        }
        try {
          const raster = rasterizeForVision(
            decoded.source,
            decoded.width,
            decoded.height,
          );
          if (!raster) {
            finishManual();
            return;
          }
          const preset = paperPreset(paper);
          const detected = detectPaperCorners(
            {
              width: raster.width,
              height: raster.height,
              data: raster.data,
            },
            {
              widthMm: preset.widthMm,
              heightMm: preset.heightMm,
            },
          );
          if (detectGen.current !== gen) {
            return;
          }
          if (detected) {
            const corners = detected.corners.map((p) =>
              clampPointToImage(
                { x: p.x * raster.scaleX, y: p.y * raster.scaleY },
                decoded.width,
                decoded.height,
              ),
            );
            applyPaperCalibration(corners, uri, paper, "edit-paper");
            if (session.Document.tools.length === 0) {
              setTraceStatus("Finding tools…");
              findToolsOnPaper(corners, raster, { replace: false });
            } else {
              setTraceStatus("Drag the green corners to match the page");
            }
            return;
          }
        } catch {
          // Fall through to manual corners.
        }
        finishManual();
      };

      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(runDetect);
      });
    } catch (err) {
      if (detectGen.current === gen) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not open this photo. Try JPEG or PNG.",
        );
        setTraceStatus(null);
      }
    }
  };

  const applyPaperCalibration = (
    corners: Vec2[],
    assetId: string,
    presetId: PaperPresetId = paper,
    nextAction?: PhotoAction,
  ) => {
    if (corners.length !== 4) {
      return;
    }
    const asset = session.Document.assets.find((a) => a.id === assetId);
    const w = asset?.widthPx ?? imageSize.w;
    const h = asset?.heightPx ?? imageSize.h;
    const clamped = corners.map((p) => clampPointToImage(p, w, h));
    const preset = paperPreset(presetId);
    const homography = computeHomography(clamped, paperWorldCorners(preset));
    dispatch({
      id: `calibrate-paper-${assetId}`,
      type: "CalibratePaper",
      label: "Calibrate paper",
      apply: (doc) =>
        upsertCalibrationCommand({
          id: `cal-${assetId}`,
          assetId,
          referenceLengthMm: preset.widthMm,
          referenceSegment: { a: clamped[0]!, b: clamped[1]! },
          homography,
          imageCorners: clamped,
        }).apply(migratePhotoToolsToImageSpace(doc)),
      invert: (d) => d,
    });
    setPaperImageCorners(clamped);
    setPendingPoints([]);
    if (nextAction) {
      setAction(nextAction);
    }
  };

  const finishPaperCalibration = (corners: Vec2[]) => {
    if (!photo || corners.length !== 4) {
      return;
    }
    applyPaperCalibration(corners, photo.id, paper, "edit-paper");
    const w = photo.widthPx ?? imageSize.w;
    const h = photo.heightPx ?? imageSize.h;
    const raster = photoSource
      ? rasterizeForVision(photoSource, w, h, 960)
      : null;
    if (raster && session.Document.tools.length === 0) {
      setTraceStatus("Finding tools…");
      findToolsOnPaper(corners, raster, { replace: false });
    }
  };

  const findToolsOnPaper = (
    corners: Vec2[],
    raster: {
      width: number;
      height: number;
      data: Uint8ClampedArray;
      scaleX: number;
      scaleY: number;
    },
    options: { replace: boolean },
  ) => {
    const cal =
      session.Document.calibrations.find((c) =>
        session.Document.assets.some((a) => a.id === c.assetId && a.kind === "photo"),
      ) ?? calibration;
    const photoAsset = session.Document.assets.find((a) => a.kind === "photo");
    if (!cal || !photoAsset) {
      return;
    }
    const found = detectToolsOnPaper(
      { width: raster.width, height: raster.height, data: raster.data },
      corners.map((p) => ({
        x: p.x / raster.scaleX,
        y: p.y / raster.scaleY,
      })),
    );
    if (found.length === 0) {
      setTraceStatus("No tools found — click Add tool, then click an object");
      return;
    }
    const imagePolygons = found.map((item) => ({
      ...item.polygon,
      id: item.polygon.id || createEntityId("poly"),
      points: item.polygon.points.map((p) => ({
        x: p.x * raster.scaleX,
        y: p.y * raster.scaleY,
      })),
    }));
    const startCount = options.replace
      ? 0
      : session.Document.tools.filter((t) => t.sourceAssetId === photoAsset.id)
          .length;
    const tools: Tool[] = imagePolygons.map((poly, i) => ({
      id: createEntityId("tool"),
      name: `Tool ${startCount + i + 1}`,
      outlines: [
        {
          ...poly,
          id: poly.id || createEntityId("poly"),
        },
      ],
      transform: identityTransform2D(),
      depthProfile: { kind: "constant", depthMm: defaultDepth },
      sourceAssetId: photoAsset.id,
      clearanceMm: traceOffset,
      outlineSpace: "image",
    }));
    dispatch({
      id: `detect-tools-${photoAsset.id}`,
      type: "DetectTools",
      label: "Detect tools",
      apply: (next) => {
        let doc = options.replace
          ? {
              ...next,
              tools: next.tools.filter((t) => t.sourceAssetId !== photoAsset.id),
            }
          : next;
        for (const tool of tools) {
          doc = upsertToolCommand(tool).apply(doc);
        }
        return syncCavitiesCommand().apply(doc);
      },
      invert: (d) => d,
    });
    setSelectedToolId(tools[0]!.id);
    setSelectedVertex(null);
    setAction("edit-points");
    setTraceStatus(
      found.length === 1
        ? "Found a tool — drag points to refine, or press Delete after selecting a point"
        : `Found ${found.length} tools — select one to edit its outline`,
    );
  };

  const runFindTools = () => {
    const corners = paperImageCornersRef.current;
    const w = photo?.widthPx ?? imageSize.w;
    const h = photo?.heightPx ?? imageSize.h;
    const raster = photoSource
      ? rasterizeForVision(photoSource, w, h, 960)
      : null;
    if (!corners || corners.length !== 4 || !raster) {
      setTraceStatus("Calibrate the paper before finding tools");
      return;
    }
    setTraceStatus("Finding tools…");
    findToolsOnPaper(corners, raster, { replace: true });
  };

  const addToolFromClick = async (pt: Vec2) => {
    if (!photo || !photoUrl || !calibration) {
      setError("Calibrate the photo before tracing tools.");
      return;
    }
    setTraceStatus("Tracing…");
    setError(null);
    try {
      const w = photo.widthPx ?? imageSize.w;
      const h = photo.heightPx ?? imageSize.h;
      const raster = photoSource
        ? rasterizeForVision(photoSource, w, h, 960)
        : null;
      const suggestion = await vision.trace({
        imageUri: photoUrl,
        calibration,
        image: raster
          ? { width: raster.width, height: raster.height, data: raster.data }
          : undefined,
        prompts: [
          {
            x: raster ? pt.x / raster.scaleX : pt.x,
            y: raster ? pt.y / raster.scaleY : pt.y,
            label: 1,
          },
        ],
      });
      const imagePolygons = raster
        ? suggestion.polygons.map((poly) => ({
            ...poly,
            points: poly.points.map((p) => ({
              x: p.x * raster.scaleX,
              y: p.y * raster.scaleY,
            })),
          }))
        : suggestion.polygons;
      let polygons: Polygon[] = imagePolygons;
      if (polygons.length === 0) {
        polygons = [
          {
            id: createEntityId("poly"),
            points: [
              { x: pt.x - 40, y: pt.y - 24 },
              { x: pt.x + 40, y: pt.y - 24 },
              { x: pt.x + 40, y: pt.y + 24 },
              { x: pt.x - 40, y: pt.y + 24 },
            ],
          },
        ];
        setTraceStatus("Could not detect the tool — drag points to match");
      } else {
        setTraceStatus("Trace ready — drag points to refine. Click a point, then press Delete to remove it.");
      }
      const tool: Tool = {
        id: createEntityId("tool"),
        name: `Tool ${doc.tools.length + 1}`,
        outlines: polygons.map((p) => ({
          ...p,
          id: p.id || createEntityId("poly"),
        })),
        transform: identityTransform2D(),
        depthProfile: { kind: "constant", depthMm: defaultDepth },
        sourceAssetId: photo.id,
        clearanceMm: traceOffset,
        outlineSpace: "image",
      };
      dispatch({
        id: `upsert-tool-${tool.id}`,
        type: "UpsertTool",
        label: `Tool ${tool.name}`,
        apply: (next) =>
          syncCavitiesCommand().apply(upsertToolCommand(tool).apply(next)),
        invert: (d) => d,
      });
      setSelectedToolId(tool.id);
      setSelectedVertex(null);
      setAction("edit-points");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Trace failed");
      setTraceStatus(null);
    }
  };

  const onImageClick = (pt: Vec2) => {
    if (action === "calibrate-paper") {
      const next = [...pendingPoints, pt];
      setPendingPoints(next);
      if (next.length === 4) {
        finishPaperCalibration(next);
      }
      return;
    }
    if (action === "edit-paper") {
      return;
    }
    if (action === "add-tool") {
      void addToolFromClick(pt);
      return;
    }
    if (action === "edit-points" && selectedToolId) {
      const tool = doc.tools.find((t) => t.id === selectedToolId);
      if (!tool) {
        return;
      }
      if (tool.outlineSpace !== "image" && !calibration) {
        return;
      }
      dispatch(
        setToolOutlinesCommand(
          tool.id,
          insertPointOnNearestOutline(
            tool.outlines,
            photoEditPoint(tool, pt, calibration),
          ),
        ),
      );
    }
  };

  const focusPaperEdit = () => {
    if (paperImageCorners?.length !== 4) {
      setAction("calibrate-paper");
      setPendingPoints([]);
      setTraceStatus("Click the four paper corners, starting bottom-left");
      return;
    }
    setAction("edit-paper");
    setTraceStatus("Drag the green corners to match the page");
  };

  const focusToolEdit = (toolId?: string) => {
    const id = toolId ?? selectedToolId ?? doc.tools.at(-1)?.id ?? null;
    if (!id) {
      setAction("add-tool");
      setTraceStatus("Click a tool to trace");
      return;
    }
    setSelectedToolId(id);
    setAction("edit-points");
    setTraceStatus("Drag a point to move it. Click a point, then press Delete to remove it.");
  };

  useEffect(() => {
    if (mode !== "photo") {
      return;
    }
    const editingPaper = action === "edit-paper" || action === "calibrate-paper";
    if (!editingPaper || paperImageCorners?.length === 4) {
      return;
    }
    if (action !== "calibrate-paper") {
      setAction("calibrate-paper");
      setPendingPoints([]);
    }
    setTraceStatus("Click the four paper corners, starting bottom-left");
  }, [mode, action, paperImageCorners]);

  const deleteToolPoint = (
    toolId: string,
    outlineIndex: number,
    pointIndex: number,
  ) => {
    const tool = doc.tools.find((t) => t.id === toolId);
    const ring = tool?.outlines[outlineIndex];
    if (!tool || !ring) {
      return;
    }
    const nextRing = removeOutlinePoint(ring.points, pointIndex);
    if (!nextRing) {
      setTraceStatus("A tool outline needs at least 3 points");
      return;
    }
    const outlines = tool.outlines.map((o, oi) =>
      oi === outlineIndex ? { ...o, points: nextRing } : { ...o, points: o.points.map((p) => ({ ...p })) },
    );
    dispatch(setToolOutlinesCommand(toolId, outlines));
    setSelectedVertex(null);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!active || mode !== "photo" || action !== "edit-points") {
        return;
      }
      if ((event.target as HTMLElement | null)?.tagName === "INPUT") {
        return;
      }
      if (event.key !== "Backspace" && event.key !== "Delete") {
        return;
      }
      if (!selectedVertex) {
        return;
      }
      event.preventDefault();
      deleteToolPoint(
        selectedVertex.toolId,
        selectedVertex.outlineIndex,
        selectedVertex.pointIndex,
      );
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, mode, action, selectedVertex, doc]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!active || mode !== "layout" || !drawingNotch) {
        return;
      }
      if (event.key !== "Escape") {
        return;
      }
      if ((event.target as HTMLElement | null)?.tagName === "INPUT") {
        return;
      }
      event.preventDefault();
      cancelNotchDraw();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, mode, drawingNotch]);

  useEffect(() => {
    if (mode !== "layout") {
      cancelNotchDraw();
    }
  }, [mode]);

  const onPaperCornerDrag = (index: number, imagePt: Vec2) => {
    if (!paperImageCorners) {
      return;
    }
    const w = photo?.widthPx ?? imageSize.w;
    const h = photo?.heightPx ?? imageSize.h;
    const next = paperImageCorners.map((p, i) =>
      i === index ? clampPointToImage(imagePt, w, h) : p,
    );
    setPaperImageCorners(next);
    paperImageCornersRef.current = next;
  };

  const onPaperCornerDragEnd = () => {
    const corners = paperImageCornersRef.current;
    if (!photo || !corners || corners.length !== 4) {
      return;
    }
    applyPaperCalibration(corners, photo.id, paper);
  };

  const onPointDrag = (
    toolId: string,
    outlineIndex: number,
    pointIndex: number,
    imagePt: Vec2,
  ) => {
    const tool = doc.tools.find((t) => t.id === toolId);
    if (!tool) {
      return;
    }
    const local = photoEditPoint(tool, imagePt, calibration);
    const outlines = tool.outlines.map((o, oi) => ({
      ...o,
      points: o.points.map((p, pi) =>
        oi === outlineIndex && pi === pointIndex ? local : { ...p },
      ),
    }));
    dispatch(setToolOutlinesCommand(toolId, outlines), {
      coalesce: pointDragRef.current,
    });
    pointDragRef.current = true;
    setSelectedVertex({ toolId, outlineIndex, pointIndex });
  };

  const onPointDragEnd = () => {
    pointDragRef.current = false;
  };

  const selected = doc.tools.find((t) => t.id === selectedToolId);
  const selectedNotchDiameter =
    selected?.builtinShape === "fingerNotch"
      ? fingerNotchDiameterMm(selected.outlines[0]?.points ?? [])
      : FINGER_NOTCH_DIAMETER_MM;
  const notchPreview = useMemo(() => {
    if (!drawPreview) {
      return null;
    }
    const diameter = notchDraft?.diameterMm ?? FINGER_NOTCH_DIAMETER_MM;
    const slot = fingerNotchFromSegment(drawPreview.a, drawPreview.b, diameter);
    return fingerNotchPoints(diameter, slot.lengthMm).map((p) =>
      applyTransform2D(p, slot.transform),
    );
  }, [drawPreview, notchDraft?.diameterMm]);
  const notchHandles = useMemo(() => {
    if (!selected || selected.builtinShape !== "fingerNotch" || drawingNotch) {
      return [];
    }
    const length = fingerNotchLengthMm(selected.outlines[0]?.points ?? []);
    const diameter = fingerNotchDiameterMm(selected.outlines[0]?.points ?? []);
    const ends = fingerNotchEndLocals(length, diameter);
    return [
      { id: "minus", point: applyTransform2D(ends.minus, selected.transform) },
      { id: "plus", point: applyTransform2D(ends.plus, selected.transform) },
    ];
  }, [selected, drawingNotch]);
  const editingNotch =
    drawingNotch && notchDraft
      ? notchDraft
      : selected?.builtinShape === "fingerNotch"
        ? {
            diameterMm: selectedNotchDiameter,
            depthMm: pocketDepthFromProfile(
              selected.depthProfile,
              fingerNotchDepthMm(layoutPocketDepth),
            ),
          }
        : null;

  const editingPocketShape =
    selected && isBuiltinPocketShape(selected)
      ? {
          kind: selected.builtinShape as PocketShapeKind,
          ...pocketShapeSizeFromOutline(
            selected.builtinShape as PocketShapeKind,
            selected.outlines[0]?.points ?? [],
          ),
          cutDepthMm: pocketDepthFromProfile(
            selected.depthProfile,
            layoutPocketDepth,
          ),
        }
      : null;

  const editingTopText =
    selected && isTopText(selected)
      ? {
          content: selected.topText?.content ?? selected.name,
          sizeMm: clampTopTextSizeMm(
            selected.topText?.sizeMm ?? TOP_TEXT_SIZE_DEFAULT_MM,
          ),
        }
      : null;

  useEffect(() => {
    if (!editingTopText || !focusTopTextRef.current) {
      return;
    }
    focusTopTextRef.current = false;
    const input = topTextInputRef.current;
    if (!input) {
      return;
    }
    input.focus();
    input.select();
  }, [editingTopText, selectedToolId]);

  const setEditingNotchDiameter = (diameterMm: number) => {
    const diameter = clampFingerNotchDiameterMm(diameterMm);
    if (drawingNotch) {
      setNotchDraft((draft) =>
        draft ? { ...draft, diameterMm: diameter } : draft,
      );
      return;
    }
    if (!selected || selected.builtinShape !== "fingerNotch") {
      return;
    }
    dispatch(setFingerNotchDiameterCommand(selected.id, diameter), {
      coalesce: true,
    });
  };

  const setEditingNotchDepth = (depthMm: number) => {
    const depth = Math.max(0.4, depthMm);
    if (drawingNotch) {
      setNotchDraft((draft) => (draft ? { ...draft, depthMm: depth } : draft));
      return;
    }
    if (!selected || selected.builtinShape !== "fingerNotch") {
      return;
    }
    dispatch(setFingerNotchDepthCommand(selected.id, depth), { coalesce: true });
  };

  const goToTrace = () => {
    setMode("photo");
  };

  const goToLayout = () => {
    if (doc.tools.length === 0) {
      setError("Trace at least one tool before layout");
      setTraceStatus("Trace a tool on the photo first");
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

  const addTopText = () => {
    cancelNotchDraw();
    const result = dispatch(addInsertTopTextCommand());
    const added = result.tools
      .filter((tool) => isTopText(tool))
      .at(-1);
    if (added) {
      focusTopTextRef.current = true;
      setSelectedToolId(added.id);
    }
  };

  const addFingerNotch = () => {
    if (drawingNotch) {
      cancelNotchDraw();
      return;
    }
    setSelectedToolId(null);
    setNotchDraft({
      diameterMm: FINGER_NOTCH_DIAMETER_MM,
      depthMm: fingerNotchDepthMm(layoutPocketDepth),
    });
    setDrawingNotch(true);
    setDrawPreview(null);
  };

  const addPocketShape = (kind: PocketShapeKind) => {
    cancelNotchDraw();
    const result = dispatch(
      addInsertShapeCommand(kind, {
        depthMm: layoutPocketDepth,
        sizeMm: POCKET_SHAPE_SIZE_DEFAULT_MM,
      }),
    );
    const created = result.tools
      .filter((tool) => isBuiltinPocketShape(tool))
      .find((tool) => !doc.tools.some((existing) => existing.id === tool.id));
    if (created) {
      setSelectedToolId(created.id);
    }
  };

  const finishNotchDraw = (world: Vec2) => {
    const start = notchDrawStartRef.current;
    const draft = notchDraft;
    notchDrawStartRef.current = null;
    setDrawPreview(null);
    setDrawingNotch(false);
    setNotchDraft(null);
    if (!start) {
      return;
    }
    const diameter = draft?.diameterMm ?? FINGER_NOTCH_DIAMETER_MM;
    const slot = fingerNotchFromSegment(start, world, diameter);
    const next = dispatch(
      addInsertShapeCommand("fingerNotch", {
        lengthMm: slot.lengthMm,
        transform: slot.transform,
        diameterMm: diameter,
        depthMm: draft?.depthMm ?? fingerNotchDepthMm(layoutPocketDepth),
      }),
    );
    const added = next.tools.find(
      (tool) => !doc.tools.some((existing) => existing.id === tool.id),
    );
    if (added) {
      setSelectedToolId(added.id);
    }
    if (bin?.kind === "binShell" && !bin.customGrid) {
      dispatch(autosizeInsertBinCommand());
    }
  };

  const rotateSelected = () => {
    if (!selected) {
      return;
    }
    dispatch(
      setToolTransformCommand(selected.id, {
        ...selected.transform,
        rotationDeg: selected.transform.rotationDeg + 90,
      }),
      { coalesce: true },
    );
  };

  const workflowTabs = (
    <nav className="topbar-tabs-wrap">
      <div className="topbar-tabs" role="tablist" aria-label="Cutout workflow">
        <button
          type="button"
          role="tab"
          className={mode === "photo" ? "active" : undefined}
          aria-selected={mode === "photo"}
          onClick={goToTrace}
        >
          Trace
        </button>
        <span className="topbar-tabs-sep" aria-hidden="true">
          <svg viewBox="0 0 8 12" width="8" height="12">
            <path
              d="M1.5 1.5 6 6 1.5 10.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <button
          type="button"
          role="tab"
          className={mode === "layout" ? "active" : undefined}
          aria-selected={mode === "layout"}
          disabled={doc.tools.length === 0}
          onClick={goToLayout}
        >
          Layout
        </button>
        <span className="topbar-tabs-sep" aria-hidden="true">
          <svg viewBox="0 0 8 12" width="8" height="12">
            <path
              d="M1.5 1.5 6 6 1.5 10.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <button
          type="button"
          role="tab"
          className={mode === "preview" ? "active" : undefined}
          aria-selected={mode === "preview"}
          disabled={doc.tools.length === 0}
          onClick={goToPreview}
        >
          Preview
        </button>
      </div>
    </nav>
  );

  useEffect(() => {
    if (!active) {
      return;
    }
    onChromeChange({
      canUndo: session.CanUndo,
      canRedo: session.CanRedo,
      canExport:
        Boolean(photoUrl) &&
        mode === "preview" &&
        Boolean(evaluation?.meshPreview.length) &&
        layoutIssues.length === 0 &&
        !exportUi,
      showExport: Boolean(photoUrl) && mode === "preview",
      showHistory: Boolean(photoUrl),
      onUndo: undo,
      onRedo: redo,
      onExport: download,
      tabs: photoUrl ? workflowTabs : undefined,
    });
  }, [active, doc, evaluation, exportUi, layoutIssues.length, mode, onChromeChange, photoUrl, session.CanUndo, session.CanRedo]);

  return (
    <>
      {!photoUrl ? (
        <PhotoUploadGate
          onBrowse={openPhotoPicker}
          onFile={(file) => {
            void onPhotoFile(file);
          }}
          status={traceStatus}
          error={error}
        />
      ) : (
        <div className="workspace">
      <aside className="dock">
        {mode === "photo" ? (
          <>
            <section>
              <label className="field">
                <span>Paper size</span>
                <span className="field-shell">
                  <select
                    value={paper}
                    onChange={(e) => {
                      const next = e.target.value as PaperPresetId;
                      setPaper(next);
                      if (paperImageCorners?.length === 4 && photo) {
                        applyPaperCalibration(
                          paperImageCorners,
                          photo.id,
                          next,
                        );
                      }
                    }}
                  >
                    <option value="letter">Letter</option>
                    <option value="a4">A4</option>
                  </select>
                </span>
              </label>
            </section>
            <section>
              <h2>Edit</h2>
              <div className="mode-switch" role="tablist" aria-label="What to edit">
                <button
                  type="button"
                  role="tab"
                  className={action === "edit-paper" || action === "calibrate-paper" ? "active" : undefined}
                  aria-selected={action === "edit-paper" || action === "calibrate-paper"}
                  disabled={!photo}
                  onClick={focusPaperEdit}
                >
                  Paper
                </button>
                <button
                  type="button"
                  role="tab"
                  className={action === "edit-points" || action === "add-tool" ? "active" : undefined}
                  aria-selected={action === "edit-points" || action === "add-tool"}
                  disabled={!calibration}
                  onClick={() => focusToolEdit()}
                >
                  Tool
                </button>
              </div>
            </section>
            <section>
              <h2>Tools</h2>
              <button
                type="button"
                className="primary"
                disabled={!calibration || !paperImageCorners}
                onClick={runFindTools}
              >
                Find tools
              </button>
              <button
                type="button"
                disabled={!calibration}
                onClick={() => {
                  setAction("add-tool");
                  setTraceStatus("Click a tool to trace");
                }}
              >
                Add tool
              </button>
              {photoTools.length === 0 ? (
                <p className="hint">Find tools on the page, or add one by clicking it.</p>
              ) : (
                <>
                  <ul className="tool-list">
                    {photoTools.map((tool) => (
                      <li
                        key={tool.id}
                        className={[
                          tool.id === selectedToolId ? "is-selected" : undefined,
                          traceIssueIds.has(tool.id) ? "has-issue" : undefined,
                        ]
                          .filter(Boolean)
                          .join(" ") || undefined}
                        onClick={() => focusToolEdit(tool.id)}
                      >
                        <input
                          value={tool.name}
                          aria-label="Tool name"
                          onFocus={() => focusToolEdit(tool.id)}
                          onChange={(e) => renameTool(tool.id, e.target.value)}
                        />
                      </li>
                    ))}
                  </ul>
                  {traceIssues.length > 0 ? (
                    <ul className="layout-issues">
                      {traceIssues.map((issue, index) => (
                        <li key={`${issue.kind}-${index}`}>
                          <button
                            type="button"
                            className="issue-link"
                            onClick={() =>
                              focusToolEdit(issuePrimaryToolId(issue))
                            }
                          >
                            {outlineIssueMessage(issue, "trace")}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
              {selected && action === "edit-points" ? (
                <div className="tool-actions">
                  <button
                    type="button"
                    className={
                      selectedVertex && selectedVertex.toolId === selected.id
                        ? "primary"
                        : undefined
                    }
                    disabled={!selectedVertex || selectedVertex.toolId !== selected.id}
                    onClick={() => {
                      if (!selectedVertex) {
                        return;
                      }
                      deleteToolPoint(
                        selectedVertex.toolId,
                        selectedVertex.outlineIndex,
                        selectedVertex.pointIndex,
                      );
                    }}
                  >
                    {selectedVertex && selectedVertex.toolId === selected.id
                      ? "Remove point"
                      : "Click a point to delete"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      dispatch(deleteToolCommand(selected.id));
                      setSelectedToolId(null);
                      setSelectedVertex(null);
                    }}
                  >
                    Delete tool
                  </button>
                </div>
              ) : null}
              {error ? <p className="error">{error}</p> : null}
              {traceStatus ? <p className="hint">{traceStatus}</p> : null}
              {saveNotice ? <p className="hint">{saveNotice}</p> : null}
              {action === "calibrate-paper" ? (
                <p className="hint">
                  Click corner {pendingPoints.length + 1} of 4, starting bottom-left
                </p>
              ) : null}
            </section>
          </>
        ) : null}

        {mode === "layout" && bin?.kind === "binShell" ? (
          <section>
            <h2>Layout</h2>
            <p className="hint">
              {bin.customGrid
                ? "Set the Gridfinity grid. Drag to rearrange, or auto-place to pack into this size."
                : "The bin grows to fit your traces. Drag to rearrange, or auto-place to pack them tightly."}
            </p>
            <label className="field">
              <span className="field-label">
                Pocket depth
                <PocketStackTip label="Pocket depth" />
              </span>
              <span className="field-shell">
                <input
                  type="number"
                  min={lengthBound(1, lengthUnit)}
                  max={lengthBound(80, lengthUnit)}
                  step={lengthStep(lengthUnit, 0.5)}
                  value={mmToDisplay(pocketDepth, lengthUnit)}
                  onChange={(e) =>
                    dispatch(
                      setAllToolsPocketDepthCommand(
                        displayToMm(Number(e.target.value), lengthUnit),
                      ),
                    )
                  }
                />
                <span className="field-suffix">{unit}</span>
              </span>
            </label>
            <label className="field">
              <span className="field-label">
                Pocket offset
                <PocketStackTip label="Pocket offset" />
              </span>
              <span className="field-shell">
                <input
                  type="number"
                  min={lengthBound(0.4, lengthUnit)}
                  max={lengthBound(20, lengthUnit)}
                  step={lengthStep(lengthUnit, 0.5)}
                  value={mmToDisplay(pocketOffset, lengthUnit)}
                  onChange={(e) =>
                    dispatch(
                      setInsertPocketOffsetCommand(
                        displayToMm(Number(e.target.value), lengthUnit),
                      ),
                    )
                  }
                />
                <span className="field-suffix">{unit}</span>
              </span>
            </label>
            <p className="hint insert-height">
              Print height {insertHeight.stackMm.toFixed(1)} mm
              {" · "}
              {insertHeight.heightUnits.toFixed(1)}U
            </p>
            <label className="field toggle">
              <span className="toggle-control">
                <input
                  type="checkbox"
                  checked={bin.customGrid === true}
                  onChange={(e) =>
                    dispatch(setInsertCustomGridCommand(e.target.checked))
                  }
                />
                <span className="toggle-track" aria-hidden="true" />
              </span>
              <span>Custom Overall Size</span>
            </label>
            {bin.customGrid ? (
              <>
                <label className="field">
                  <span>Grid width</span>
                  <span className="field-shell">
                    <input
                      type="number"
                      min={1}
                      max={50}
                      step={1}
                      value={bin.unitsX}
                      onChange={(e) =>
                        dispatch(
                          setInsertGridUnitsCommand(
                            clampUnitCount(Number(e.target.value)),
                            bin.unitsY,
                          ),
                          { coalesce: true },
                        )
                      }
                    />
                    <span className="field-suffix">U</span>
                  </span>
                </label>
                <label className="field">
                  <span>Grid length</span>
                  <span className="field-shell">
                    <input
                      type="number"
                      min={1}
                      max={50}
                      step={1}
                      value={bin.unitsY}
                      onChange={(e) =>
                        dispatch(
                          setInsertGridUnitsCommand(
                            bin.unitsX,
                            clampUnitCount(Number(e.target.value)),
                          ),
                          { coalesce: true },
                        )
                      }
                    />
                    <span className="field-suffix">U</span>
                  </span>
                </label>
              </>
            ) : null}
            <label className="field toggle">
              <span className="toggle-control">
                <input
                  type="checkbox"
                  checked={bin.customGridSize === true}
                  onChange={(e) =>
                    dispatch(setInsertCustomGridSizeCommand(e.target.checked))
                  }
                />
                <span className="toggle-track" aria-hidden="true" />
              </span>
              <span>Custom Grid Size</span>
            </label>
            {bin.customGridSize ? (
              <label className="field">
                <span>Grid size</span>
                <span className="field-shell">
                  <NumericField
                    min={lengthBound(10, lengthUnit)}
                    max={lengthBound(100, lengthUnit)}
                    step={lengthStep(lengthUnit, 0.5)}
                    value={mmToDisplay(doc.gridfinity.gridSizeMm, lengthUnit)}
                    onCommit={(display) =>
                      dispatch(
                        setInsertGridSizeMmCommand(
                          displayToMm(display, lengthUnit),
                        ),
                        { coalesce: true },
                      )
                    }
                  />
                  <span className="field-suffix">{unit}</span>
                </span>
              </label>
            ) : null}
            <span className="field-label">Lip Design</span>
            <div className="mode-switch" role="radiogroup" aria-label="Lip Design">
              {LIP_DESIGNS.map((design) => (
                <button
                  key={design}
                  type="button"
                  role="radio"
                  aria-checked={(bin.lipDesign ?? "default") === design}
                  className={
                    (bin.lipDesign ?? "default") === design ? "active" : undefined
                  }
                  onClick={() => dispatch(setInsertLipDesignCommand(design))}
                >
                  {design === "default" ? "Default" : "None"}
                </button>
              ))}
            </div>
            <label className="field toggle">
              <span className="toggle-control">
                <input
                  type="checkbox"
                  checked={bin.splitToBuildPlate === true}
                  onChange={(e) =>
                    dispatch(setInsertSplitToBuildPlateCommand(e.target.checked))
                  }
                />
                <span className="toggle-track" aria-hidden="true" />
              </span>
              <span>Split to build plate</span>
            </label>
            {bin.splitToBuildPlate ? (
              <>
                <label className="field">
                  <span>Width</span>
                  <span className="field-shell">
                    <NumericField
                      min={lengthBound(40, lengthUnit)}
                      max={lengthBound(600, lengthUnit)}
                      step={lengthStep(lengthUnit, 1)}
                      value={mmToDisplay(
                        bin.buildPlateWidthMm ?? DEFAULT_INSERT_BUILD_PLATE_MM,
                        lengthUnit,
                      )}
                      onCommit={(display) =>
                        dispatch(
                          setInsertBuildPlateSizeCommand(
                            displayToMm(display, lengthUnit),
                            bin.buildPlateDepthMm ??
                              DEFAULT_INSERT_BUILD_PLATE_MM,
                          ),
                          { coalesce: true },
                        )
                      }
                    />
                    <span className="field-suffix">{unit}</span>
                  </span>
                </label>
                <label className="field">
                  <span>Depth</span>
                  <span className="field-shell">
                    <NumericField
                      min={lengthBound(40, lengthUnit)}
                      max={lengthBound(600, lengthUnit)}
                      step={lengthStep(lengthUnit, 1)}
                      value={mmToDisplay(
                        bin.buildPlateDepthMm ?? DEFAULT_INSERT_BUILD_PLATE_MM,
                        lengthUnit,
                      )}
                      onCommit={(display) =>
                        dispatch(
                          setInsertBuildPlateSizeCommand(
                            bin.buildPlateWidthMm ??
                              DEFAULT_INSERT_BUILD_PLATE_MM,
                            displayToMm(display, lengthUnit),
                          ),
                          { coalesce: true },
                        )
                      }
                    />
                    <span className="field-suffix">{unit}</span>
                  </span>
                </label>
                {(() => {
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
                  return (
                    <p className="hint">
                      {plan.segments.length} segment
                      {plan.segments.length === 1 ? "" : "s"}
                      {" · "}
                      max {plan.maxCellsX}×{plan.maxCellsY} per bed
                    </p>
                  );
                })()}
              </>
            ) : null}
            <span className="field-label">Trace offset</span>
            <div className="mode-switch trace-offset" role="radiogroup" aria-label="Trace offset">
              {TRACE_OFFSET_LEVELS.map((level) => (
                <button
                  key={level}
                  type="button"
                  role="radio"
                  aria-checked={traceLevel === level}
                  className={traceLevel === level ? "active" : undefined}
                  onClick={() => dispatch(setTraceOffsetCommand(level))}
                >
                  {level === "none"
                    ? "None"
                    : level === "small"
                      ? "Small"
                      : level === "medium"
                        ? "Medium"
                        : "Large"}
                </button>
              ))}
            </div>
            {layoutIssues.length > 0 ? (
              <ul className="layout-issues">
                {layoutIssues.map((issue, index) => (
                  <li
                    key={`${issue.kind}-${index}`}
                    className={isBoundsWarning(issue) ? "is-warn" : undefined}
                  >
                    <button
                      type="button"
                      className="issue-link"
                      onClick={() =>
                        setSelectedToolId(issuePrimaryToolId(issue))
                      }
                    >
                      {outlineIssueMessage(issue, "layout")}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <h2>Add Shapes</h2>
            <div className="layout-shape-list">
              {(
                [
                  ["circle", "Circle"],
                  ["square", "Square"],
                  ["rectangle", "Rectangle"],
                  ["hexagon", "Hexagon"],
                ] as const
              ).map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  className="layout-shape"
                  onClick={() => addPocketShape(kind)}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className={["layout-shape", drawingNotch ? "primary" : undefined]
                  .filter(Boolean)
                  .join(" ")}
                onClick={addFingerNotch}
              >
                Finger notch
              </button>
              <button
                type="button"
                className="layout-shape"
                onClick={addTopText}
              >
                Text
              </button>
            </div>
            {drawingNotch ? (
              <p className="hint">
                Click and drag across the bin to draw the slot. Press Esc to
                cancel.
              </p>
            ) : null}
            <h2>Tools</h2>
            <button
              type="button"
              className="layout-autoplace"
              onClick={() =>
                dispatch(
                  prepareInsertLayoutCommand({
                    arrangementId: "insert-layout",
                    clearanceMm: traceOffset,
                  }),
                )
              }
            >
              Auto-place
            </button>
            {doc.tools.length === 0 ? <p className="hint">No tools yet</p> : null}
            <ul className="tool-list">
              {doc.tools.map((tool) => (
                <li
                  key={tool.id}
                  className={[
                    tool.id === selectedToolId ? "is-selected" : undefined,
                    layoutCollisionIds.has(tool.id) ? "has-issue" : undefined,
                    layoutWarnIds.has(tool.id) ? "has-warn" : undefined,
                  ]
                    .filter(Boolean)
                    .join(" ") || undefined}
                  onClick={() => {
                    cancelNotchDraw();
                    setSelectedToolId(tool.id);
                  }}
                >
                  <input
                    value={tool.name}
                    aria-label="Tool name"
                    onFocus={() => {
                      cancelNotchDraw();
                      setSelectedToolId(tool.id);
                    }}
                    onChange={(e) => renameTool(tool.id, e.target.value)}
                  />
                </li>
              ))}
            </ul>
            {editingNotch || editingPocketShape || editingTopText || selected ? (
              <div className="tool-actions">
                {editingNotch ? (
                  <div className="shape-fields">
                    <label className="field">
                      <span>Diameter</span>
                      <span className="field-shell">
                        <NumericField
                          min={lengthBound(
                            FINGER_NOTCH_DIAMETER_MIN_MM,
                            lengthUnit,
                          )}
                          max={lengthBound(
                            FINGER_NOTCH_DIAMETER_MAX_MM,
                            lengthUnit,
                          )}
                          step={lengthStep(lengthUnit, 0.5)}
                          value={mmToDisplay(
                            editingNotch.diameterMm,
                            lengthUnit,
                          )}
                          onCommit={(display) =>
                            setEditingNotchDiameter(
                              displayToMm(display, lengthUnit),
                            )
                          }
                        />
                        <span className="field-suffix">{unit}</span>
                      </span>
                    </label>
                    <label className="field">
                      <span>Depth</span>
                      <span className="field-shell">
                        <NumericField
                          min={lengthBound(0.4, lengthUnit)}
                          max={lengthBound(80, lengthUnit)}
                          step={lengthStep(lengthUnit, 0.5)}
                          value={mmToDisplay(editingNotch.depthMm, lengthUnit)}
                          onCommit={(display) =>
                            setEditingNotchDepth(
                              displayToMm(display, lengthUnit),
                            )
                          }
                        />
                        <span className="field-suffix">{unit}</span>
                      </span>
                    </label>
                  </div>
                ) : null}
                {editingPocketShape ? (
                  <div className="shape-fields">
                    {editingPocketShape.kind === "rectangle" ? (
                      <>
                        <label className="field">
                          <span>Width</span>
                          <span className="field-shell">
                            <NumericField
                              min={lengthBound(
                                POCKET_SHAPE_SIZE_MIN_MM,
                                lengthUnit,
                              )}
                              max={lengthBound(
                                POCKET_SHAPE_SIZE_MAX_MM,
                                lengthUnit,
                              )}
                              step={lengthStep(lengthUnit, 0.5)}
                              value={mmToDisplay(
                                editingPocketShape.widthMm,
                                lengthUnit,
                              )}
                              onCommit={(display) => {
                                if (!selected) {
                                  return;
                                }
                                dispatch(
                                  setPocketShapeSizeCommand(selected.id, {
                                    widthMm: clampPocketShapeSizeMm(
                                      displayToMm(display, lengthUnit),
                                    ),
                                    heightMm: editingPocketShape.depthMm,
                                  }),
                                  { coalesce: true },
                                );
                              }}
                            />
                            <span className="field-suffix">{unit}</span>
                          </span>
                        </label>
                        <label className="field">
                          <span>Length</span>
                          <span className="field-shell">
                            <NumericField
                              min={lengthBound(
                                POCKET_SHAPE_SIZE_MIN_MM,
                                lengthUnit,
                              )}
                              max={lengthBound(
                                POCKET_SHAPE_SIZE_MAX_MM,
                                lengthUnit,
                              )}
                              step={lengthStep(lengthUnit, 0.5)}
                              value={mmToDisplay(
                                editingPocketShape.depthMm,
                                lengthUnit,
                              )}
                              onCommit={(display) => {
                                if (!selected) {
                                  return;
                                }
                                dispatch(
                                  setPocketShapeSizeCommand(selected.id, {
                                    widthMm: editingPocketShape.widthMm,
                                    heightMm: clampPocketShapeSizeMm(
                                      displayToMm(display, lengthUnit),
                                    ),
                                  }),
                                  { coalesce: true },
                                );
                              }}
                            />
                            <span className="field-suffix">{unit}</span>
                          </span>
                        </label>
                      </>
                    ) : (
                      <label className="field">
                        <span>
                          {editingPocketShape.kind === "circle"
                            ? "Diameter"
                            : editingPocketShape.kind === "hexagon"
                              ? "Flat-to-flat"
                              : "Size"}
                        </span>
                        <span className="field-shell">
                          <NumericField
                            min={lengthBound(
                              POCKET_SHAPE_SIZE_MIN_MM,
                              lengthUnit,
                            )}
                            max={lengthBound(
                              POCKET_SHAPE_SIZE_MAX_MM,
                              lengthUnit,
                            )}
                            step={lengthStep(lengthUnit, 0.5)}
                            value={mmToDisplay(
                              editingPocketShape.sizeMm,
                              lengthUnit,
                            )}
                            onCommit={(display) => {
                              if (!selected) {
                                return;
                              }
                              dispatch(
                                setPocketShapeSizeCommand(selected.id, {
                                  sizeMm: clampPocketShapeSizeMm(
                                    displayToMm(display, lengthUnit),
                                  ),
                                }),
                                { coalesce: true },
                              );
                            }}
                          />
                          <span className="field-suffix">{unit}</span>
                        </span>
                      </label>
                    )}
                    <label className="field">
                      <span>Cut depth</span>
                      <span className="field-shell">
                        <NumericField
                          min={lengthBound(0.4, lengthUnit)}
                          max={lengthBound(80, lengthUnit)}
                          step={lengthStep(lengthUnit, 0.5)}
                          value={mmToDisplay(
                            editingPocketShape.cutDepthMm,
                            lengthUnit,
                          )}
                          onCommit={(display) => {
                            if (!selected) {
                              return;
                            }
                            dispatch(
                              setPocketShapeDepthCommand(
                                selected.id,
                                displayToMm(display, lengthUnit),
                              ),
                              { coalesce: true },
                            );
                          }}
                        />
                        <span className="field-suffix">{unit}</span>
                      </span>
                    </label>
                  </div>
                ) : null}
                {editingTopText && selected ? (
                  <div className="shape-fields">
                    <label className="field">
                      <span>Text</span>
                      <input
                        ref={topTextInputRef}
                        value={editingTopText.content}
                        aria-label="Top text content"
                        onChange={(e) =>
                          dispatch(
                            setTopTextContentCommand(
                              selected.id,
                              e.target.value,
                            ),
                            { coalesce: true },
                          )
                        }
                      />
                    </label>
                    <label className="field">
                      <span>Letter height</span>
                      <span className="field-shell">
                        <NumericField
                          min={lengthBound(TOP_TEXT_SIZE_MIN_MM, lengthUnit)}
                          max={lengthBound(TOP_TEXT_SIZE_MAX_MM, lengthUnit)}
                          step={lengthStep(lengthUnit, 0.5)}
                          value={mmToDisplay(
                            editingTopText.sizeMm,
                            lengthUnit,
                          )}
                          onCommit={(display) =>
                            dispatch(
                              setTopTextSizeCommand(
                                selected.id,
                                displayToMm(display, lengthUnit),
                              ),
                              { coalesce: true },
                            )
                          }
                        />
                        <span className="field-suffix">{unit}</span>
                      </span>
                    </label>
                    <p className="field-hint">
                      Minimum {TOP_TEXT_SIZE_MIN_MM} mm for clean 1 mm raised
                      print.
                    </p>
                  </div>
                ) : null}
                {selected ? (
                  <div className="tool-actions-row">
                    {selected.builtinShape === "fingerNotch" ||
                    isBuiltinPocketShape(selected) ||
                    isTopText(selected) ? (
                      <button type="button" onClick={rotateSelected}>
                        Rotate 90°
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="danger"
                      onClick={() => {
                        dispatch(deleteToolCommand(selected.id));
                        setSelectedToolId(null);
                        setSelectedVertex(null);
                      }}
                    >
                      <svg
                        className="btn-icon"
                        viewBox="0 0 16 16"
                        aria-hidden="true"
                      >
                        <path
                          d="M3.5 4.5h9M6.5 4.5V3.25h3V4.5M5 4.5l.5 8.25h5L11 4.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M7 7v4M9 7v4"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.4"
                          strokeLinecap="round"
                        />
                      </svg>
                      Delete
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}

        {mode === "preview" ? (
          <section>
            <h2>Preview</h2>
            <p className="hint">
              Orbit the insert to inspect cutouts. Export STL or STEP from the
              top bar.
            </p>
            <label className="field color-field">
              <span>Bin color</span>
              <input
                type="color"
                value={binColor}
                aria-label="Bin color"
                onChange={(e) => setBinColor(e.target.value)}
              />
            </label>
            <label className="field color-field">
              <span>Insert color</span>
              <input
                type="color"
                value={insertColor}
                aria-label="Insert color"
                onChange={(e) => setInsertColor(e.target.value)}
              />
            </label>
            {busy ? <p className="hint">Updating mesh…</p> : null}
            {layoutIssues.length > 0 ? (
              <ul className="layout-issues">
                {layoutIssues.map((issue, index) => (
                  <li
                    key={`${issue.kind}-${index}`}
                    className={isBoundsWarning(issue) ? "is-warn" : undefined}
                  >
                    {outlineIssueMessage(issue, "layout")}
                  </li>
                ))}
              </ul>
            ) : null}
            {error ? <p className="error">{error}</p> : null}
          </section>
        ) : null}
      </aside>

      <main className="stage">
        {mode === "photo" ? (
          <div className="canvas-stage">
            {photoUrl ? (
              <>
                <PhotoCanvas
                  imageUrl={photoUrl}
                  imageWidth={photo?.widthPx ?? imageSize.w}
                  imageHeight={photo?.heightPx ?? imageSize.h}
                  tools={photoTools}
                  selectedToolId={selectedToolId}
                  issueToolIds={traceIssueIds}
                  measurements={doc.measurements}
                  calibration={calibration}
                  action={action}
                  pendingPoints={pendingPoints}
                  paperQuad={paperImageCorners}
                  imageSource={photoSource}
                  onImageClick={onImageClick}
                  onPointDrag={onPointDrag}
                  onPointDragEnd={onPointDragEnd}
                  onPointDelete={deleteToolPoint}
                  onPointSelect={setSelectedVertex}
                  selectedVertex={selectedVertex}
                  onPaperCornerDrag={onPaperCornerDrag}
                    onPaperCornerDragEnd={onPaperCornerDragEnd}
                />
              </>
            ) : (
              <div className="empty-stage">
                <p>Upload a top-down photo of tools on paper to start tracing.</p>
              </div>
            )}
          </div>
        ) : null}
        {mode === "layout" && bin?.kind === "binShell" ? (
          <div className="canvas-stage">
            <LayoutCanvas
              widthMm={outer.widthMm}
              depthMm={outer.depthMm}
              unitsX={bin.unitsX}
              unitsY={bin.unitsY}
              lipInsetMm={
                bin.lipDesign === "default" ? stackingLipTaperWidthMm() : 0
              }
              splitTiles={layoutSplitTiles}
              tools={layoutTools}
              selectedToolId={selectedToolId}
              issueToolIds={layoutCollisionIds}
              warnToolIds={layoutWarnIds}
              drawing={drawingNotch}
              previewOutline={notchPreview}
              handles={notchHandles}
              onSelect={setSelectedToolId}
              onMove={(id: string, transform: Transform2D) => {
                dispatch(setToolTransformCommand(id, transform), {
                  coalesce: layoutDragRef.current,
                });
                layoutDragRef.current = true;
              }}
              onMoveEnd={() => {
                layoutDragRef.current = false;
                if (!bin.customGrid) {
                  dispatch(autosizeInsertBinCommand());
                }
              }}
              onDrawStart={(world) => {
                notchDrawStartRef.current = world;
                setDrawPreview({ a: world, b: world });
              }}
              onDrawMove={(world) => {
                const start = notchDrawStartRef.current;
                if (!start) {
                  return;
                }
                setDrawPreview({ a: start, b: world });
              }}
              onDrawEnd={finishNotchDraw}
              onDrawCancel={cancelNotchDraw}
              onHandleMove={(id, world) => {
                if (!selected || selected.builtinShape !== "fingerNotch") {
                  return;
                }
                const diameter = fingerNotchDiameterMm(
                  selected.outlines[0]?.points ?? [],
                );
                const slot = fingerNotchByMovingEnd(
                  fingerNotchLengthMm(selected.outlines[0]?.points ?? []),
                  selected.transform,
                  id as FingerNotchEnd,
                  world,
                  diameter,
                );
                dispatch(
                  setFingerNotchSlotCommand(
                    selected.id,
                    slot.lengthMm,
                    slot.transform,
                  ),
                  { coalesce: layoutDragRef.current },
                );
                layoutDragRef.current = true;
              }}
              onHandleMoveEnd={() => {
                layoutDragRef.current = false;
                if (!bin.customGrid) {
                  dispatch(autosizeInsertBinCommand());
                }
              }}
            />
          </div>
        ) : null}
        {mode === "preview" ? (
          <div className="canvas-stage">
            <InsertPreview
              meshes={evaluation?.meshPreview ?? []}
              binColor={binColor}
              insertColor={insertColor}
            />
          </div>
        ) : null}
      </main>
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void onPhotoFile(file);
          }
          e.target.value = "";
        }}
      />
      {exportUi ? (
        <ExportDialog
          open
          title={exportDialogTitle(exportUi.format)}
          description={exportUi.description}
          fraction={exportUi.fraction}
          error={exportUi.error}
          onDismiss={dismissExport}
        />
      ) : null}
    </>
  );
}
