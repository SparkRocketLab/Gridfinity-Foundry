import { useEffect, useRef, useState } from "react";
import type {
  Calibration,
  Measurement,
  Tool,
  Vec2,
} from "@gridfinity-studio/document";
import { applyTransform2D } from "@gridfinity-studio/document";
import { applyHomography, invertHomography } from "@gridfinity-studio/vision";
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

export type PhotoAction =
  | "select"
  | "calibrate-paper"
  | "calibrate-length"
  | "measure"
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
  measurements: Measurement[];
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
  onPointSelect?: (vertex: {
    toolId: string;
    outlineIndex: number;
    pointIndex: number;
  }) => void;
  selectedVertex?: {
    toolId: string;
    outlineIndex: number;
    pointIndex: number;
  } | null;
  onPaperCornerDrag?: (index: number, imagePt: Vec2) => void;
  onPaperCornerDragEnd?: () => void;
};

function worldToImage(pt: Vec2, calibration?: Calibration): Vec2 {
  if (!calibration?.homography || calibration.homography.length < 9) {
    return pt;
  }
  try {
    return applyHomography(invertHomography(calibration.homography), pt);
  } catch {
    return pt;
  }
}

function toolOutlinePointToImage(
  point: Vec2,
  tool: Tool,
  calibration?: Calibration,
): Vec2 {
  if (tool.outlineSpace === "image") {
    return point;
  }
  return worldToImage(applyTransform2D(point, tool.transform), calibration);
}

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
  measurements,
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
  selectedVertex,
  onPaperCornerDrag,
  onPaperCornerDragEnd,
}: PhotoCanvasProps) {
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
    ctx.fillStyle = "#d8dee6";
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
          issue ? "#c23b2a" : selected ? "#1f6feb" : "#c23b2a",
          selected || issue,
        );
        if (selected && action === "edit-points") {
          pts.forEach((p, pi) => {
            const isSel =
              selectedVertex?.toolId === tool.id &&
              selectedVertex.outlineIndex === oi &&
              selectedVertex.pointIndex === pi;
            ctx.fillStyle = "#fff";
            ctx.strokeStyle = isSel ? "#0f766e" : "#1f6feb";
            ctx.lineWidth = line;
            ctx.beginPath();
            ctx.arc(p.x, p.y, dot * (isSel ? 1.05 : 0.75), 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          });
        }
      });
    }

    for (const m of measurements) {
      ctx.strokeStyle = "#1f6feb";
      ctx.fillStyle = "#1f6feb";
      ctx.lineWidth = line;
      ctx.beginPath();
      ctx.moveTo(m.a.x, m.a.y);
      ctx.lineTo(m.b.x, m.b.y);
      ctx.stroke();
      const mx = (m.a.x + m.b.x) / 2;
      const my = (m.a.y + m.b.y) / 2;
      const label =
        m.label ??
        (typeof m.lengthMm === "number" ? `${m.lengthMm.toFixed(1)} mm` : "");
      ctx.font = `${Math.max(12 / view.scale, 14 / view.scale)}px 'Source Sans 3', sans-serif`;
      ctx.fillText(label, mx + 6 / view.scale, my - 6 / view.scale);
    }

    if (paperQuad && paperQuad.length === 4) {
      drawRing(paperQuad, "#16a34a", true);
      const editingPaper = action === "edit-paper";
      for (const p of paperQuad) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, editingPaper ? dot * 1.15 : dot, 0, Math.PI * 2);
        ctx.fillStyle = "#16a34a";
        ctx.fill();
        if (editingPaper) {
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = line;
          ctx.stroke();
        }
      }
    } else if (calibration) {
      ctx.strokeStyle = "#16a34a";
      ctx.lineWidth = line;
      ctx.beginPath();
      ctx.moveTo(calibration.referenceSegment.a.x, calibration.referenceSegment.a.y);
      ctx.lineTo(calibration.referenceSegment.b.x, calibration.referenceSegment.b.y);
      ctx.stroke();
    }

    if (pendingPoints.length > 0) {
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = line;
      ctx.beginPath();
      ctx.moveTo(pendingPoints[0]!.x, pendingPoints[0]!.y);
      for (let i = 1; i < pendingPoints.length; i += 1) {
        ctx.lineTo(pendingPoints[i]!.x, pendingPoints[i]!.y);
      }
      ctx.stroke();
    }

    ctx.fillStyle = "#f59e0b";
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
    measurements,
    calibration,
    action,
    pendingPoints,
    paperQuad,
    imageSource,
    imageVersion,
    view,
    viewSize,
    selectedVertex,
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
          {selectedVertex
            ? "Point selected — press Delete to remove it"
            : "Drag points to move. Click a point, then press Delete to remove it. Click an edge to add one."}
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
