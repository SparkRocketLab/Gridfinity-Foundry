import { useEffect, useMemo, useRef, useState } from "react";
import {
  DocumentSession,
  syncCavitiesCommand,
  upsertAssetCommand,
  upsertCalibrationCommand,
  upsertToolCommand,
  setToolOutlinesCommand,
  type Command,
} from "@gridfinity-studio/app-core";
import {
  createEntityId,
  identityTransform2D,
  insertPointOnNearestOutline,
  migratePhotoToolsToImageSpace,
  removeOutlinePoint,
  type Calibration,
  type Polygon,
  type StudioDocument,
  type Tool,
  type Vec2,
} from "@gridfinity-studio/document";
import {
  createVisionBackend,
  detectPaperCorners,
  detectToolsOnPaper,
  clampPointToImage,
  computeHomography,
  homographyWithKnownLength,
  paperPreset,
  paperWorldCorners,
  type PaperPresetId,
} from "@gridfinity-studio/vision";
import {
  decodePhotoBlob,
  decodePhotoFile,
  isHeicFile,
  rasterizeForVision,
  closePhotoSource,
} from "./decodePhoto";
import {
  photoEditPoint,
  nextSelectedVertices,
  toolVertexImagePoint,
  type TraceVertex,
} from "./insertPhotoMath";
import { configurePhotoFileInput, isLikelyPhotoFile } from "./pickPhotoFile";
import type { PhotoAction } from "./PhotoCanvas";
import type { InsertMode } from "./InsertWorkflowTabs";

export type InsertDispatch = (
  command: Command,
  options?: { coalesce?: boolean },
) => StudioDocument;

export type PhotoSelectedVertex = TraceVertex;

export type UseInsertPhotoSessionArgs = {
  session: DocumentSession;
  doc: StudioDocument;
  dispatch: InsertDispatch;
  mode: InsertMode;
  setMode: (mode: InsertMode) => void;
  selectedToolId: string | null;
  setSelectedToolId: (id: string | null) => void;
  defaultDepth: number;
  traceOffset: number;
  active: boolean;
  setError: (error: string | null) => void;
};

export function useInsertPhotoSession({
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
}: UseInsertPhotoSessionArgs) {
  const vision = useMemo(() => createVisionBackend(), []);
  const blobUrls = useRef(new Map<string, string>());
  const blobs = useRef(new Map<string, Blob>());
  const fileRef = useRef<HTMLInputElement>(null);
  const [action, setAction] = useState<PhotoAction>("select");
  const [paper, setPaper] = useState<PaperPresetId>("letter");
  const [pendingPoints, setPendingPoints] = useState<Vec2[]>([]);
  const [traceStatus, setTraceStatus] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState({ w: 800, h: 600 });
  const [paperImageCorners, setPaperImageCorners] = useState<Vec2[] | null>(
    null,
  );
  const paperImageCornersRef = useRef<Vec2[] | null>(null);
  paperImageCornersRef.current = paperImageCorners;
  const [photoSource, setPhotoSource] = useState<CanvasImageSource | null>(
    null,
  );
  const photoSourceRef = useRef<CanvasImageSource | null>(null);
  const detectGen = useRef(0);
  const pointDragRef = useRef(false);
  const [selectedVertices, setSelectedVertices] = useState<TraceVertex[]>([]);
  const [measuringLength, setMeasuringLength] = useState(false);
  const selectedVertex =
    selectedVertices[selectedVertices.length - 1] ?? null;

  const setSelectedVertex = (vertex: TraceVertex | null) => {
    if (vertex === null) {
      setSelectedVertices([]);
      return;
    }
    setSelectedVertices([vertex]);
  };

  const onSelectVertex = (vertex: TraceVertex) => {
    setSelectedVertices((prev) =>
      nextSelectedVertices(prev, vertex, measuringLength),
    );
  };

  const startMeasureLength = () => {
    setMeasuringLength(true);
    setSelectedVertices([]);
    setAction("edit-points");
    setTraceStatus("Click two outline points, then enter the real distance");
  };

  const cancelMeasureLength = () => {
    setMeasuringLength(false);
    setSelectedVertices([]);
    setTraceStatus(null);
  };

  const photo = doc.assets.find((a) => a.kind === "photo");
  const photoUrl = photo ? blobUrls.current.get(photo.uri) ?? null : null;
  const calibration = photo
    ? doc.calibrations.find((c) => c.assetId === photo.id)
    : undefined;

  const replacePhotoSource = (next: CanvasImageSource | null) => {
    closePhotoSource(photoSourceRef.current);
    photoSourceRef.current = next;
    setPhotoSource(next);
  };

  useEffect(() => {
    return () => closePhotoSource(photoSourceRef.current);
  }, []);

  const adoptStoredBlobs = async (incoming: Map<string, Blob>) => {
    for (const [uri, blob] of incoming) {
      blobs.current.set(uri, blob);
      if (!blobUrls.current.has(uri)) {
        blobUrls.current.set(uri, URL.createObjectURL(blob));
      }
    }
    const photoAsset = session.Document.assets.find((asset) => asset.kind === "photo");
    if (!photoAsset) {
      return;
    }
    const blob = blobs.current.get(photoAsset.uri);
    if (!blob) {
      return;
    }
    try {
      const decoded = await decodePhotoBlob(blob, photoAsset.mimeType);
      const previous = blobUrls.current.get(photoAsset.uri);
      if (previous && previous !== decoded.objectUrl) {
        URL.revokeObjectURL(previous);
      }
      blobs.current.set(photoAsset.uri, decoded.blob);
      blobUrls.current.set(photoAsset.uri, decoded.objectUrl);
      replacePhotoSource(decoded.source);
      setImageSize({ w: decoded.width, h: decoded.height });
      const cal = session.Document.calibrations.find(
        (item) => item.assetId === photoAsset.id,
      );
      setPaperImageCorners(
        cal?.imageCorners && cal.imageCorners.length === 4
          ? cal.imageCorners.map((point) => ({ x: point.x, y: point.y }))
          : null,
      );
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not open the saved photo",
      );
    }
  };

  const syncPaperCornersFromDoc = (next: StudioDocument) => {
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

  const openPhotoPicker = () => {
    const input = fileRef.current;
    if (!input) {
      return;
    }
    configurePhotoFileInput(input);
    input.click();
  };

  const applyPaperCalibration = (
    corners: Vec2[],
    assetId: string,
    presetId: PaperPresetId = paper,
    nextAction?: PhotoAction,
    scaleSegment?: Calibration["scaleSegment"] | null,
  ) => {
    if (corners.length !== 4) {
      return;
    }
    const asset = session.Document.assets.find((a) => a.id === assetId);
    const w = asset?.widthPx ?? imageSize.w;
    const h = asset?.heightPx ?? imageSize.h;
    const clamped = corners.map((p) => clampPointToImage(p, w, h));
    const preset = paperPreset(presetId);
    const paperHomography = computeHomography(
      clamped,
      paperWorldCorners(preset),
    );
    const existing = session.Document.calibrations.find(
      (c) => c.assetId === assetId,
    );
    const segment =
      scaleSegment === undefined
        ? existing?.scaleSegment
        : (scaleSegment ?? undefined);
    const homography = segment
      ? homographyWithKnownLength(
          paperHomography,
          segment.a,
          segment.b,
          segment.lengthMm,
        )
      : paperHomography;
    dispatch({
      id: `calibrate-paper-${assetId}`,
      type: "CalibratePaper",
      label: scaleSegment ? "Set known length" : "Calibrate paper",
      apply: (doc) =>
        upsertCalibrationCommand({
          id: `cal-${assetId}`,
          assetId,
          referenceLengthMm: preset.widthMm,
          referenceSegment: { a: clamped[0]!, b: clamped[1]! },
          homography,
          imageCorners: clamped,
          scaleSegment: segment,
        }).apply(migratePhotoToolsToImageSpace(doc)),
      invert: (d) => d,
    });
    setPaperImageCorners(clamped);
    setPendingPoints([]);
    if (nextAction) {
      setAction(nextAction);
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
        session.Document.assets.some(
          (a) => a.id === c.assetId && a.kind === "photo",
        ),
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
              tools: next.tools.filter(
                (t) => t.sourceAssetId !== photoAsset.id,
              ),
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
    setMeasuringLength(false);
    setAction("edit-points");
    setTraceStatus(
      found.length === 1
        ? "Found a tool — drag points to refine, or press Delete after selecting a point"
        : `Found ${found.length} tools — select one to edit its outline`,
    );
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
        setTraceStatus(
          "Trace ready — drag points to refine. Click a point, then press Delete to remove it.",
        );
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
      setMeasuringLength(false);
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
      if (measuringLength) {
        return;
      }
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
    setMeasuringLength(false);
    setSelectedVertices([]);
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
    if (id !== selectedToolId) {
      setSelectedVertices([]);
      setMeasuringLength(false);
    }
    setAction("edit-points");
    setTraceStatus(
      measuringLength && id === selectedToolId
        ? "Click two outline points, then enter the real distance"
        : "Drag points to move, or click an edge to add a point",
    );
  };

  useEffect(() => {
    if (mode !== "photo") {
      return;
    }
    const editingPaper =
      action === "edit-paper" || action === "calibrate-paper";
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
      oi === outlineIndex
        ? { ...o, points: nextRing }
        : { ...o, points: o.points.map((p) => ({ ...p })) },
    );
    dispatch(setToolOutlinesCommand(toolId, outlines));
    setSelectedVertex(null);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!active || mode !== "photo") {
        return;
      }
      if ((event.target as HTMLElement | null)?.tagName === "INPUT") {
        return;
      }
      if (measuringLength && event.key === "Escape") {
        event.preventDefault();
        cancelMeasureLength();
        return;
      }
      if (event.key === "n" || event.key === "N" || event.key === "Enter") {
        event.preventDefault();
        onAddTool();
        return;
      }
      if (
        action === "edit-points" &&
        (event.key === "Backspace" || event.key === "Delete") &&
        selectedVertex
      ) {
        event.preventDefault();
        deleteToolPoint(
          selectedVertex.toolId,
          selectedVertex.outlineIndex,
          selectedVertex.pointIndex,
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, mode, action, selectedVertex, measuringLength, doc]);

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
    if (!measuringLength) {
      setSelectedVertices([{ toolId, outlineIndex, pointIndex }]);
    }
  };

  const onPointDragEnd = () => {
    pointDragRef.current = false;
  };

  const onPaperChange = (next: PaperPresetId) => {
    setPaper(next);
    if (paperImageCorners?.length === 4 && photo) {
      applyPaperCalibration(paperImageCorners, photo.id, next);
    }
  };

  const onAddTool = () => {
    setMeasuringLength(false);
    setSelectedVertices([]);
    setAction("add-tool");
    setTraceStatus("Click a tool to trace");
  };

  const setKnownLength = (lengthMm: number) => {
    if (!photo || !paperImageCorners || paperImageCorners.length !== 4) {
      return;
    }
    if (!(lengthMm > 0.5) || !Number.isFinite(lengthMm)) {
      setTraceStatus("Enter a length greater than 0.5 mm");
      return;
    }
    if (!measuringLength || selectedVertices.length !== 2) {
      return;
    }
    const tool = doc.tools.find((t) => t.id === selectedVertices[0]!.toolId);
    if (!tool) {
      return;
    }
    const a = toolVertexImagePoint(tool, selectedVertices[0]!, calibration);
    const b = toolVertexImagePoint(tool, selectedVertices[1]!, calibration);
    if (!a || !b) {
      return;
    }
    if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-3) {
      setTraceStatus("Pick two distinct points");
      return;
    }
    applyPaperCalibration(paperImageCorners, photo.id, paper, undefined, {
      a,
      b,
      lengthMm,
    });
    setTraceStatus(
      "Scale updated from the known length. Other traces use the same calibration.",
    );
  };

  const clearKnownLength = () => {
    if (!photo || !paperImageCorners || paperImageCorners.length !== 4) {
      return;
    }
    applyPaperCalibration(paperImageCorners, photo.id, paper, undefined, null);
    setTraceStatus("Using paper size for scale");
  };

  return {
    action,
    paper,
    pendingPoints,
    paperImageCorners,
    photoSource,
    imageSize,
    traceStatus,
    setTraceStatus,
    selectedVertex,
    selectedVertices,
    measuringLength,
    setSelectedVertex,
    onSelectVertex,
    startMeasureLength,
    cancelMeasureLength,
    setKnownLength,
    clearKnownLength,
    photo,
    photoUrl,
    adoptStoredBlobs,
    calibration,
      blobs,
    blobUrls,
    fileRef,
    openPhotoPicker,
    onPhotoFile,
    syncPaperCornersFromDoc,
    focusPaperEdit,
    focusToolEdit,
    runFindTools,
    onAddTool,
    onPaperChange,
    deleteToolPoint,
    onImageClick,
    onPointDrag,
    onPointDragEnd,
    onPaperCornerDrag,
    onPaperCornerDragEnd,
  };
}
