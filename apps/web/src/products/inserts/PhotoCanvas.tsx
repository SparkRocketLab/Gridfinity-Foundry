import { useEffect, useRef, useState } from "react";
import { useStudioTheme } from "../../studio/ThemeProvider";
import { themeColor } from "../../studio/theme";
import type {
  Calibration,
  Tool,
  Vec2,
} from "@gridfinity-studio/document";
import {
  PHOTO_ZOOM_STEP,
  canvasToImage,
  clampPhotoView,
  fitPhotoView,
  panPhotoView,
  photoZoomPercent,
  zoomPhotoViewAt,
  type PhotoView,
} from "./photoView";
import {
  sameTraceVertex,
  toolOutlinePointToImage,
  type TraceVertex,
} from "./insertPhotoMath";

export type PhotoAction =
  | "select"
  | "calibrate-paper"
  | "add-tool"
  | "edit-paper"
  | "edit-points";

type PhotoCanvasProps = {
  imageUrl: string | null;
  imageWidth: number;
  imageHeight: number;
  tools: Tool[];
  selectedToolId: string | null;
  issueToolIds?: ReadonlySet<string>;
  calibration?: Calibration;
  action: PhotoAction;
  pendingPoints: Vec2[];
  paperQuad?: Vec2[] | null;
  imageSource?: CanvasImageSource | null;
  onImageClick: (pt: Vec2, event: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointDrag: (
    toolId: string,
    outlineIndex: number,
    pointIndex: number,
    imagePt: Vec2,
  ) => void;
  onPointDragEnd?: () => void;
  onPointDelete?: (
    toolId: string,
    outlineIndex: number,
    pointIndex: number,
  ) => void;
  onPointSelect?: (vertex: TraceVertex) => void;
  selectedVertices?: TraceVertex[];
  measuringLength?: boolean;
  dimensionLabel?: string | null;
  onPaperCornerDrag?: (index: number, imagePt: Vec2) => void;
  onPaperCornerDragEnd?: () => void;
};

function isPanPointer(event: React.PointerEvent): boolean {
  return event.button === 1 || event.button === 2 || event.altKey;
}

export function PhotoCanvas({
  imageUrl,
  imageWidth,
  imageHeight,
  tools,
  selectedToolId,
  issueToolIds,
  calibration,
  action,
  pendingPoints,
  paperQuad,
  imageSource,
  onImageClick,
  onPointDrag,
  onPointDragEnd,
  onPointDelete,
  onPointSelect,
  selectedVertices = [],
  measuringLength = false,
  dimensionLabel = null,
  onPaperCornerDrag,
  onPaperCornerDragEnd,
}: PhotoCanvasProps) {
  const { theme } = useStudioTheme();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<CanvasImageSource | null>(null);
  const viewRef = useRef<PhotoView>({ scale: 1, panX: 0, panY: 0 });
  const fitModeRef = useRef(true);
  const [imageVersion, setImageVersion] = useState(0);
  const [view, setView] = useState<PhotoView>({ scale: 1, panX: 0, panY: 0 });
  const [viewSize, setViewSize] = useState({ w: 1, h: 1 });
  const [panning, setPanning] = useState(false);
  const dragRef = useRef<{
    toolId: string;
    outlineIndex: number;
    pointIndex: number;
  } | null>(null);
  const panRef = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(
    null,
  );
  const paperDragRef = useRef<{ pointerId: number; index: number } | null>(null);

  const applyView = (next: PhotoView, fit = false) => {
    fitModeRef.current = fit;
    viewRef.current = next;
    setView(next);
  };

  useEffect(() => {
    if (imageSource) {
      imageRef.current = imageSource;
      setImageVersion((n) => n + 1);
      return;
    }
    if (!imageUrl) {
      imageRef.current = null;
      setImageVersion((n) => n + 1);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) {
        return;
      }
      const finish = (source: CanvasImageSource) => {
        if (cancelled) {
          return;
        }
        imageRef.current = source;
        setImageVersion((n) => n + 1);
      };
      if (typeof createImageBitmap === "function") {
        void createImageBitmap(img, { imageOrientation: "from-image" })
          .then(finish)
          .catch(() => finish(img));
      } else {
        finish(img);
      }
    };
    img.src = imageUrl;
    return () => {
      cancelled = true;
    };
  }, [imageUrl, imageSource]);

  useEffect(() => {
    fitModeRef.current = true;
    const wrap = wrapRef.current;
    if (!wrap) {
      return;
    }
    applyView(
      fitPhotoView(wrap.clientWidth, wrap.clientHeight, imageWidth, imageHeight),
      true,
    );
  }, [imageUrl, imageWidth, imageHeight]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) {
      return;
    }
    const sync = () => {
      const w = Math.max(1, wrap.clientWidth);
      const h = Math.max(1, wrap.clientHeight);
      setViewSize({ w, h });
      const next = fitModeRef.current
        ? fitPhotoView(w, h, imageWidth, imageHeight)
        : clampPhotoView(viewRef.current, w, h, imageWidth, imageHeight);
      viewRef.current = next;
      setView(next);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [imageWidth, imageHeight]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const factor =
        event.deltaMode === 0
          ? Math.exp(-event.deltaY * 0.0016)
          : event.deltaY < 0
            ? PHOTO_ZOOM_STEP
            : 1 / PHOTO_ZOOM_STEP;
      applyView(
        zoomPhotoViewAt(
          viewRef.current,
          factor,
          event.clientX - rect.left,
          event.clientY - rect.top,
          viewSize.w,
          viewSize.h,
          imageWidth,
          imageHeight,
        ),
      );
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [viewSize, imageWidth, imageHeight]);

  const clientToImagePt = (event: {
    clientX: number;
    clientY: number;
  }): Vec2 => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return { x: 0, y: 0 };
    }
    const rect = canvas.getBoundingClientRect();
    return canvasToImage(
      viewRef.current,
      event.clientX - rect.left,
      event.clientY - rect.top,
    );
  };

  const zoomBy = (factor: number) => {
    applyView(
      zoomPhotoViewAt(
        viewRef.current,
        factor,
        viewSize.w / 2,
        viewSize.h / 2,
        viewSize.w,
        viewSize.h,
        imageWidth,
        imageHeight,
      ),
    );
  };

  const fit = () => {
    applyView(fitPhotoView(viewSize.w, viewSize.h, imageWidth, imageHeight), true);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(viewSize.w * dpr));
    canvas.height = Math.max(1, Math.round(viewSize.h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const accent = themeColor("--accent", "#1e66f5");
    const danger = themeColor("--danger", "#d20f39");
    const success = themeColor("--success", "#40a02b");
    const peach = themeColor("--peach", "#fe640b");
    const muted = themeColor("--muted", "#6c6f85");
    const handle = themeColor("--handle", "#eff1f5");
    ctx.fillStyle = themeColor("--stage", "#dce0e8");
    ctx.fillRect(0, 0, viewSize.w, viewSize.h);
    ctx.setTransform(
      dpr * view.scale,
      0,
      0,
      dpr * view.scale,
      dpr * view.panX,
      dpr * view.panY,
    );
    const img = imageSource ?? imageRef.current;
    if (img) {
      ctx.drawImage(img, 0, 0, imageWidth, imageHeight);
    }

    const line = Math.max(1 / view.scale, 2 / view.scale);
    const dot = Math.max(3 / view.scale, 6 / view.scale);

    const drawRing = (points: Vec2[], color: string, fill = false) => {
      if (points.length < 2) {
        return;
      }
      ctx.beginPath();
      ctx.moveTo(points[0]!.x, points[0]!.y);
      for (let i = 1; i < points.length; i += 1) {
        ctx.lineTo(points[i]!.x, points[i]!.y);
      }
      ctx.closePath();
      ctx.strokeStyle = color;
      ctx.lineWidth = line;
      ctx.stroke();
      if (fill) {
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.18;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    };

    for (const tool of tools) {
      const selected = tool.id === selectedToolId;
      const issue = issueToolIds?.has(tool.id) ?? false;
      tool.outlines.forEach((outline, oi) => {
        const pts = outline.points.map((p) =>
          toolOutlinePointToImage(p, tool, calibration),
        );
        drawRing(
          pts,
          issue ? danger : selected ? accent : danger,
          selected || issue,
        );
        if (selected && action === "edit-points") {
          pts.forEach((p, pi) => {
            const isSel = selectedVertices.some((vertex) =>
              sameTraceVertex(vertex, {
                toolId: tool.id,
                outlineIndex: oi,
                pointIndex: pi,
              }),
            );
            ctx.fillStyle = handle;
            ctx.strokeStyle = isSel ? accent : muted;
            ctx.lineWidth = line;
            ctx.beginPath();
            ctx.arc(p.x, p.y, dot * (isSel ? 1.05 : 0.75), 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          });
        }
      });
    }

    if (action === "edit-points" && measuringLength && selectedVertices.length === 2) {
      const tool = tools.find((t) => t.id === selectedVertices[0]!.toolId);
      if (tool) {
        const a = selectedVertices[0]!;
        const b = selectedVertices[1]!;
        const pa = tool.outlines[a.outlineIndex]?.points[a.pointIndex];
        const pb = tool.outlines[b.outlineIndex]?.points[b.pointIndex];
        if (pa && pb) {
          const ia = toolOutlinePointToImage(pa, tool, calibration);
          const ib = toolOutlinePointToImage(pb, tool, calibration);
          ctx.strokeStyle = accent;
          ctx.lineWidth = line;
          ctx.setLineDash([dot * 1.4, dot * 0.9]);
          ctx.beginPath();
          ctx.moveTo(ia.x, ia.y);
          ctx.lineTo(ib.x, ib.y);
          ctx.stroke();
          ctx.setLineDash([]);
          const label = dimensionLabel;
          if (label) {
            const mx = (ia.x + ib.x) / 2;
            const my = (ia.y + ib.y) / 2;
            ctx.font = `${Math.max(11 / view.scale, 14 / view.scale)}px 'Source Sans 3', sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "bottom";
            ctx.lineWidth = Math.max(3 / view.scale, 4 / view.scale);
            ctx.strokeStyle = handle;
            ctx.strokeText(label, mx, my - dot);
            ctx.fillStyle = accent;
            ctx.fillText(label, mx, my - dot);
          }
        }
      }
    }

    if (paperQuad && paperQuad.length === 4) {
      drawRing(paperQuad, success, true);
      const editingPaper = action === "edit-paper";
      for (const p of paperQuad) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, editingPaper ? dot * 1.15 : dot, 0, Math.PI * 2);
        ctx.fillStyle = success;
        ctx.fill();
        if (editingPaper) {
          ctx.strokeStyle = handle;
          ctx.lineWidth = line;
          ctx.stroke();
        }
      }
    } else if (calibration) {
      ctx.strokeStyle = success;
      ctx.lineWidth = line;
      ctx.beginPath();
      ctx.moveTo(calibration.referenceSegment.a.x, calibration.referenceSegment.a.y);
      ctx.lineTo(calibration.referenceSegment.b.x, calibration.referenceSegment.b.y);
      ctx.stroke();
    }

    if (pendingPoints.length > 0) {
      ctx.strokeStyle = peach;
      ctx.lineWidth = line;
      ctx.beginPath();
      ctx.moveTo(pendingPoints[0]!.x, pendingPoints[0]!.y);
      for (let i = 1; i < pendingPoints.length; i += 1) {
        ctx.lineTo(pendingPoints[i]!.x, pendingPoints[i]!.y);
      }
      ctx.stroke();
    }

    ctx.fillStyle = peach;
    for (const p of pendingPoints) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, dot, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [
    imageUrl,
    imageWidth,
    imageHeight,
    tools,
    selectedToolId,
    issueToolIds,
    calibration,
    action,
    pendingPoints,
    paperQuad,
    imageSource,
    imageVersion,
    view,
    viewSize,
    selectedVertices,
    measuringLength,
    dimensionLabel,
    theme,
  ]);

  const hitSlop = 12 / Math.max(view.scale, 0.001);

  return (
    <div className="photo-view" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className="photo-canvas"
        style={{
          cursor: panning
            ? "grabbing"
            : action === "edit-paper"
              ? "grab"
              : "crosshair",
        }}
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={(event) => {
          if (isPanPointer(event)) {
            event.preventDefault();
            panRef.current = {
              pointerId: event.pointerId,
              lastX: event.clientX,
              lastY: event.clientY,
            };
            setPanning(true);
            (event.target as HTMLCanvasElement).setPointerCapture(event.pointerId);
            return;
          }
          const pt = clientToImagePt(event);
          if (action === "edit-paper" && paperQuad && paperQuad.length === 4) {
            const paperSlop = hitSlop * 1.6;
            let best = { d: paperSlop, i: -1 };
            paperQuad.forEach((p, i) => {
              const d = Math.hypot(p.x - pt.x, p.y - pt.y);
              if (d < best.d) {
                best = { d, i };
              }
            });
            if (best.i >= 0) {
              paperDragRef.current = { pointerId: event.pointerId, index: best.i };
              (event.target as HTMLCanvasElement).setPointerCapture(event.pointerId);
              return;
            }
          }
          if (action === "edit-points" && selectedToolId) {
            const tool = tools.find((t) => t.id === selectedToolId);
            if (tool) {
              let best = { d: hitSlop, oi: 0, pi: 0 };
              tool.outlines.forEach((outline, oi) => {
                outline.points.forEach((p, pi) => {
                  const img = toolOutlinePointToImage(p, tool, calibration);
                  const d = Math.hypot(img.x - pt.x, img.y - pt.y);
                  if (d < best.d) {
                    best = { d, oi, pi };
                  }
                });
              });
              if (best.d < hitSlop) {
                onPointSelect?.({
                  toolId: tool.id,
                  outlineIndex: best.oi,
                  pointIndex: best.pi,
                });
                if (event.shiftKey) {
                  onPointDelete?.(tool.id, best.oi, best.pi);
                  return;
                }
                dragRef.current = {
                  toolId: tool.id,
                  outlineIndex: best.oi,
                  pointIndex: best.pi,
                };
                (event.target as HTMLCanvasElement).setPointerCapture(event.pointerId);
                return;
              }
            }
          }
          onImageClick(pt, event);
        }}
        onPointerMove={(event) => {
          if (panRef.current && panRef.current.pointerId === event.pointerId) {
            const dx = event.clientX - panRef.current.lastX;
            const dy = event.clientY - panRef.current.lastY;
            panRef.current.lastX = event.clientX;
            panRef.current.lastY = event.clientY;
            applyView(
              panPhotoView(
                viewRef.current,
                dx,
                dy,
                viewSize.w,
                viewSize.h,
                imageWidth,
                imageHeight,
              ),
            );
            return;
          }
          if (paperDragRef.current?.pointerId === event.pointerId) {
            onPaperCornerDrag?.(
              paperDragRef.current.index,
              clientToImagePt(event),
            );
            return;
          }
          if (!dragRef.current) {
            return;
          }
          onPointDrag(
            dragRef.current.toolId,
            dragRef.current.outlineIndex,
            dragRef.current.pointIndex,
            clientToImagePt(event),
          );
        }}
        onPointerUp={(event) => {
          if (panRef.current?.pointerId === event.pointerId) {
            panRef.current = null;
            setPanning(false);
          }
          if (paperDragRef.current?.pointerId === event.pointerId) {
            paperDragRef.current = null;
            onPaperCornerDragEnd?.();
          }
          if (dragRef.current) {
            dragRef.current = null;
            onPointDragEnd?.();
          }
        }}
      />
      {action === "edit-points" ? (
        <div className="photo-edit-hint" role="status">
          {measuringLength
            ? selectedVertices.length === 2
              ? "Enter the real distance between these points to refine the scale"
              : selectedVertices.length === 1
                ? "Click a second outline point"
                : "Click two outline points to set a known length"
            : selectedVertices.length === 1
              ? "Drag to move this point, or press Delete to remove it"
              : "Drag points to move. Click an edge to add a point."}
        </div>
      ) : null}
      <div className="photo-zoom" role="group" aria-label="Photo zoom">
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => zoomBy(1 / PHOTO_ZOOM_STEP)}
        >
          −
        </button>
        <button
          type="button"
          className="photo-zoom-pct"
          aria-label="Fit photo on screen"
          title="Fit on screen"
          onClick={fit}
        >
          {photoZoomPercent(view.scale)}%
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => zoomBy(PHOTO_ZOOM_STEP)}
        >
          +
        </button>
        <button type="button" onClick={fit}>
          Fit
        </button>
      </div>
    </div>
  );
}
