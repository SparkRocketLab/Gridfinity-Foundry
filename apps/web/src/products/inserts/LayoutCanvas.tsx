import { useEffect, useRef } from "react";
import type { Tool, Transform2D, Vec2 } from "@gridfinity-studio/document";
import { applyTransform2D, offsetPolygon } from "@gridfinity-studio/document";
import { isBuiltinShape } from "@gridfinity-studio/gridfinity";

const PAD = 28;
const HANDLE_SIZE = 7;
const HANDLE_HIT = 11;
const BIN_FILL = "#c5c9cf";
const BIN_STROKE = "#6b7280";
const TOOL_FILL = "#ffffff";
const TOOL_STROKE = "#1f2328";
const TOOL_SELECTED_FILL = "#f7f9fb";
const NOTCH_FILL = "#d8dbe0";
const NOTCH_STROKE = "#d06a32";
const ISSUE_FILL = "rgba(194,59,42,0.18)";
const ISSUE_STROKE = "#c23b2a";
const WARN_FILL = "rgba(212,160,24,0.22)";
const WARN_STROKE = "#c49214";

type LayoutHandle = { id: string; point: Vec2 };

type LayoutCanvasProps = {
  widthMm: number;
  depthMm: number;
  unitsX: number;
  unitsY: number;
  /** Inset (mm) from the outer footprint for the stacking-lip inner edge. */
  lipInsetMm?: number;
  tools: Tool[];
  selectedToolId: string | null;
  issueToolIds?: ReadonlySet<string>;
  warnToolIds?: ReadonlySet<string>;
  drawing?: boolean;
  previewOutline?: Vec2[] | null;
  handles?: LayoutHandle[];
  onSelect: (toolId: string | null) => void;
  onMove: (toolId: string, transform: Transform2D) => void;
  onMoveEnd?: () => void;
  onDrawStart?: (world: Vec2) => void;
  onDrawMove?: (world: Vec2) => void;
  onDrawEnd?: (world: Vec2) => void;
  onDrawCancel?: () => void;
  onHandleMove?: (id: string, world: Vec2) => void;
  onHandleMoveEnd?: () => void;
};

function worldToCanvas(
  p: Vec2,
  widthMm: number,
  depthMm: number,
  canvasW: number,
  canvasH: number,
  pad: number,
): Vec2 {
  const usableW = canvasW - pad * 2;
  const usableH = canvasH - pad * 2;
  const scale = Math.min(usableW / widthMm, usableH / depthMm);
  return {
    x: pad + p.x * scale,
    y: canvasH - pad - p.y * scale,
  };
}

function toolWorldPoints(tool: Tool): Vec2[] {
  return tool.outlines.flatMap((outline) =>
    offsetPolygon(
      outline.points.map((p) => applyTransform2D(p, tool.transform)),
      tool.clearanceMm ?? 0,
    ),
  );
}

function canvasToWorld(
  p: Vec2,
  widthMm: number,
  depthMm: number,
  canvasW: number,
  canvasH: number,
  pad: number,
): Vec2 {
  const usableW = canvasW - pad * 2;
  const usableH = canvasH - pad * 2;
  const scale = Math.min(usableW / widthMm, usableH / depthMm);
  return {
    x: (p.x - pad) / scale,
    y: (canvasH - pad - p.y) / scale,
  };
}

function hitHandle(
  pt: Vec2,
  handles: LayoutHandle[],
  widthMm: number,
  depthMm: number,
  canvasW: number,
  canvasH: number,
): string | null {
  for (let i = handles.length - 1; i >= 0; i -= 1) {
    const handle = handles[i]!;
    const hp = worldToCanvas(handle.point, widthMm, depthMm, canvasW, canvasH, PAD);
    if (
      Math.abs(pt.x - hp.x) <= HANDLE_HIT / 2 &&
      Math.abs(pt.y - hp.y) <= HANDLE_HIT / 2
    ) {
      return handle.id;
    }
  }
  return null;
}

function strokeRing(
  ctx: CanvasRenderingContext2D,
  ring: Vec2[],
  fill: string,
  stroke: string,
  lineWidth: number,
  dashed = false,
) {
  if (ring.length < 2) {
    return;
  }
  ctx.beginPath();
  ctx.moveTo(ring[0]!.x, ring[0]!.y);
  for (const p of ring.slice(1)) {
    ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.setLineDash(dashed ? [3.5, 2.75] : []);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
}

function toolCanvasRing(
  tool: Tool,
  widthMm: number,
  depthMm: number,
  canvasW: number,
  canvasH: number,
): Vec2[][] {
  return tool.outlines.map((outline) =>
    offsetPolygon(
      outline.points.map((p) => applyTransform2D(p, tool.transform)),
      tool.clearanceMm ?? 0,
    ).map((p) => worldToCanvas(p, widthMm, depthMm, canvasW, canvasH, PAD)),
  );
}

function hitToolsInOrder(tools: Tool[]): Tool[] {
  const traces = tools.filter((tool) => !isBuiltinShape(tool));
  const notches = tools.filter((tool) => isBuiltinShape(tool));
  return [...traces].reverse().concat([...notches].reverse());
}

export function LayoutCanvas({
  widthMm,
  depthMm,
  unitsX,
  unitsY,
  lipInsetMm = 0,
  tools,
  selectedToolId,
  issueToolIds,
  warnToolIds,
  drawing = false,
  previewOutline,
  handles = [],
  onSelect,
  onMove,
  onMoveEnd,
  onDrawStart,
  onDrawMove,
  onDrawEnd,
  onDrawCancel,
  onHandleMove,
  onHandleMoveEnd,
}: LayoutCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sizeRef = useRef({ w: 640, h: 480 });
  const dragRef = useRef<
    | { kind: "tool"; toolId: string; start: Vec2; origin: Transform2D }
    | { kind: "handle"; id: string }
    | { kind: "draw" }
    | null
  >(null);

  useEffect(() => {
    if (!drawing && dragRef.current?.kind === "draw") {
      dragRef.current = null;
    }
  }, [drawing]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const parent = canvas.parentElement;
    const w = parent?.clientWidth ?? 640;
    const h = parent?.clientHeight ?? 480;
    const dpr = window.devicePixelRatio || 1;
    const bw = Math.max(1, Math.round(w * dpr));
    const bh = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    sizeRef.current = { w, h };
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#e8eef4";
    ctx.fillRect(0, 0, w, h);
    const origin = worldToCanvas({ x: 0, y: 0 }, widthMm, depthMm, w, h, PAD);
    const far = worldToCanvas({ x: widthMm, y: depthMm }, widthMm, depthMm, w, h, PAD);
    ctx.fillStyle = BIN_FILL;
    ctx.strokeStyle = BIN_STROKE;
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 3.5]);
    ctx.fillRect(origin.x, far.y, far.x - origin.x, origin.y - far.y);
    ctx.strokeRect(origin.x, far.y, far.x - origin.x, origin.y - far.y);
    if (lipInsetMm > 0.05) {
      const lipOrigin = worldToCanvas(
        { x: lipInsetMm, y: lipInsetMm },
        widthMm,
        depthMm,
        w,
        h,
        PAD,
      );
      const lipFar = worldToCanvas(
        { x: widthMm - lipInsetMm, y: depthMm - lipInsetMm },
        widthMm,
        depthMm,
        w,
        h,
        PAD,
      );
      ctx.strokeStyle = "rgba(80,88,98,0.55)";
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(
        lipOrigin.x,
        lipFar.y,
        lipFar.x - lipOrigin.x,
        lipOrigin.y - lipFar.y,
      );
    }
    ctx.setLineDash([]);

    ctx.strokeStyle = "rgba(80,88,98,0.28)";
    ctx.lineWidth = 1;
    for (let col = 1; col < unitsX; col += 1) {
      const x = (col / unitsX) * widthMm;
      const a = worldToCanvas({ x, y: 0 }, widthMm, depthMm, w, h, PAD);
      const b = worldToCanvas({ x, y: depthMm }, widthMm, depthMm, w, h, PAD);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (let row = 1; row < unitsY; row += 1) {
      const y = (row / unitsY) * depthMm;
      const a = worldToCanvas({ x: 0, y }, widthMm, depthMm, w, h, PAD);
      const b = worldToCanvas({ x: widthMm, y }, widthMm, depthMm, w, h, PAD);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    ctx.fillStyle = "#5b6472";
    ctx.font = "12px 'Source Sans 3', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(
      `${unitsX} × ${unitsY} Gridfinity`,
      (origin.x + far.x) / 2,
      far.y - 18,
    );

    const drawTool = (tool: Tool) => {
      const selected = tool.id === selectedToolId;
      const issue = issueToolIds?.has(tool.id) ?? false;
      const warn = !issue && (warnToolIds?.has(tool.id) ?? false);
      const notch = isBuiltinShape(tool);
      for (const ring of toolCanvasRing(tool, widthMm, depthMm, w, h)) {
        if (notch) {
          strokeRing(
            ctx,
            ring,
            warn ? WARN_FILL : NOTCH_FILL,
            issue ? ISSUE_STROKE : warn ? WARN_STROKE : NOTCH_STROKE,
            selected || issue || warn ? 1.25 : 1,
            true,
          );
          continue;
        }
        strokeRing(
          ctx,
          ring,
          issue
            ? ISSUE_FILL
            : warn
              ? WARN_FILL
              : selected
                ? TOOL_SELECTED_FILL
                : TOOL_FILL,
          issue ? ISSUE_STROKE : warn ? WARN_STROKE : TOOL_STROKE,
          selected || issue || warn ? 1.25 : 1,
        );
      }
    };

    for (const tool of tools.filter((tool) => isBuiltinShape(tool))) {
      drawTool(tool);
    }
    if (previewOutline && previewOutline.length >= 2) {
      const ring = previewOutline.map((p) =>
        worldToCanvas(p, widthMm, depthMm, w, h, PAD),
      );
      strokeRing(ctx, ring, NOTCH_FILL, NOTCH_STROKE, 1, true);
    }
    for (const tool of tools.filter((tool) => !isBuiltinShape(tool))) {
      drawTool(tool);
    }

    for (const handle of handles) {
      const p = worldToCanvas(handle.point, widthMm, depthMm, w, h, PAD);
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = NOTCH_STROKE;
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.fillRect(
        p.x - HANDLE_SIZE / 2,
        p.y - HANDLE_SIZE / 2,
        HANDLE_SIZE,
        HANDLE_SIZE,
      );
      ctx.strokeRect(
        p.x - HANDLE_SIZE / 2,
        p.y - HANDLE_SIZE / 2,
        HANDLE_SIZE,
        HANDLE_SIZE,
      );
    }
  }, [
    widthMm,
    depthMm,
    unitsX,
    unitsY,
    lipInsetMm,
    tools,
    selectedToolId,
    issueToolIds,
    warnToolIds,
    previewOutline,
    handles,
  ]);

  const eventToCanvas = (event: React.PointerEvent<HTMLCanvasElement>): Vec2 => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  return (
    <canvas
      ref={canvasRef}
      className={["layout-canvas", drawing ? "is-drawing" : undefined]
        .filter(Boolean)
        .join(" ")}
      onPointerDown={(event) => {
        const canvas = canvasRef.current;
        if (!canvas) {
          return;
        }
        const pt = eventToCanvas(event);
        const { w, h } = sizeRef.current;
        const world = canvasToWorld(
          pt,
          widthMm,
          depthMm,
          w,
          h,
          PAD,
        );
        if (drawing) {
          dragRef.current = { kind: "draw" };
          onDrawStart?.(world);
          canvas.setPointerCapture(event.pointerId);
          return;
        }
        const handleId = hitHandle(
          pt,
          handles,
          widthMm,
          depthMm,
          w,
          h,
        );
        if (handleId) {
          dragRef.current = { kind: "handle", id: handleId };
          canvas.setPointerCapture(event.pointerId);
          return;
        }
        let hit: Tool | null = null;
        for (const tool of hitToolsInOrder(tools)) {
          const pts = toolWorldPoints(tool);
          if (pts.length === 0) {
            continue;
          }
          const xs = pts.map((p) => p.x);
          const ys = pts.map((p) => p.y);
          if (
            world.x >= Math.min(...xs) &&
            world.x <= Math.max(...xs) &&
            world.y >= Math.min(...ys) &&
            world.y <= Math.max(...ys)
          ) {
            hit = tool;
            break;
          }
        }
        onSelect(hit?.id ?? null);
        if (hit) {
          dragRef.current = {
            kind: "tool",
            toolId: hit.id,
            start: world,
            origin: hit.transform,
          };
          canvas.setPointerCapture(event.pointerId);
        }
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current;
        const canvas = canvasRef.current;
        if (!drag || !canvas) {
          return;
        }
        const { w, h } = sizeRef.current;
        const world = canvasToWorld(
          eventToCanvas(event),
          widthMm,
          depthMm,
          w,
          h,
          PAD,
        );
        if (drag.kind === "draw") {
          onDrawMove?.(world);
          return;
        }
        if (drag.kind === "handle") {
          onHandleMove?.(drag.id, world);
          return;
        }
        onMove(drag.toolId, {
          ...drag.origin,
          translation: {
            x: drag.origin.translation.x + (world.x - drag.start.x),
            y: drag.origin.translation.y + (world.y - drag.start.y),
          },
        });
      }}
      onPointerUp={(event) => {
        const drag = dragRef.current;
        const canvas = canvasRef.current;
        dragRef.current = null;
        if (!drag) {
          return;
        }
        if (drag.kind === "draw") {
          if (canvas) {
            const { w, h } = sizeRef.current;
            const world = canvasToWorld(
              eventToCanvas(event),
              widthMm,
              depthMm,
              w,
              h,
              PAD,
            );
            onDrawEnd?.(world);
          }
          return;
        }
        if (drag.kind === "handle") {
          onHandleMoveEnd?.();
          return;
        }
        onMoveEnd?.();
      }}
      onPointerCancel={() => {
        const drag = dragRef.current;
        dragRef.current = null;
        if (drag?.kind === "draw") {
          onDrawCancel?.();
          return;
        }
        if (drag?.kind === "handle") {
          onHandleMoveEnd?.();
          return;
        }
        if (drag?.kind === "tool") {
          onMoveEnd?.();
        }
      }}
    />
  );
}
