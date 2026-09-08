import { useEffect, useRef } from "react";
import type { Tool, Transform2D, Vec2 } from "@gridfinity-studio/document";
import { applyTransform2D, offsetPolygon } from "@gridfinity-studio/document";

type LayoutCanvasProps = {
  widthMm: number;
  depthMm: number;
  unitsX: number;
  unitsY: number;
  tools: Tool[];
  selectedToolId: string | null;
  issueToolIds?: ReadonlySet<string>;
  onSelect: (toolId: string | null) => void;
  onMove: (toolId: string, transform: Transform2D) => void;
  onMoveEnd?: () => void;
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

export function LayoutCanvas({
  widthMm,
  depthMm,
  unitsX,
  unitsY,
  tools,
  selectedToolId,
  issueToolIds,
  onSelect,
  onMove,
  onMoveEnd,
}: LayoutCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{
    toolId: string;
    start: Vec2;
    origin: Transform2D;
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const parent = canvas.parentElement;
    const w = parent?.clientWidth ?? 640;
    const h = parent?.clientHeight ?? 480;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    const pad = 28;
    ctx.fillStyle = "#e8eef4";
    ctx.fillRect(0, 0, w, h);
    const origin = worldToCanvas({ x: 0, y: 0 }, widthMm, depthMm, w, h, pad);
    const far = worldToCanvas({ x: widthMm, y: depthMm }, widthMm, depthMm, w, h, pad);
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#1f6feb";
    ctx.lineWidth = 2;
    ctx.fillRect(origin.x, far.y, far.x - origin.x, origin.y - far.y);
    ctx.strokeRect(origin.x, far.y, far.x - origin.x, origin.y - far.y);

    ctx.strokeStyle = "rgba(31,111,235,0.28)";
    ctx.lineWidth = 1;
    for (let col = 1; col < unitsX; col += 1) {
      const x = (col / unitsX) * widthMm;
      const a = worldToCanvas({ x, y: 0 }, widthMm, depthMm, w, h, pad);
      const b = worldToCanvas({ x, y: depthMm }, widthMm, depthMm, w, h, pad);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (let row = 1; row < unitsY; row += 1) {
      const y = (row / unitsY) * depthMm;
      const a = worldToCanvas({ x: 0, y }, widthMm, depthMm, w, h, pad);
      const b = worldToCanvas({ x: widthMm, y }, widthMm, depthMm, w, h, pad);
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

    for (const tool of tools) {
      const selected = tool.id === selectedToolId;
      const issue = issueToolIds?.has(tool.id) ?? false;
      for (const outline of tool.outlines) {
        const ring = offsetPolygon(
          outline.points.map((p) => applyTransform2D(p, tool.transform)),
          tool.clearanceMm ?? 0,
        ).map((p) => worldToCanvas(p, widthMm, depthMm, w, h, pad));
        if (ring.length < 2) {
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(ring[0]!.x, ring[0]!.y);
        for (const p of ring.slice(1)) {
          ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        ctx.fillStyle = issue
          ? "rgba(194,59,42,0.28)"
          : selected
            ? "rgba(31,111,235,0.28)"
            : "rgba(194,59,42,0.22)";
        ctx.strokeStyle = issue ? "#c23b2a" : selected ? "#1f6feb" : "#c23b2a";
        ctx.lineWidth = selected || issue ? 2.5 : 1.5;
        ctx.fill();
        ctx.stroke();
      }
    }
  }, [widthMm, depthMm, unitsX, unitsY, tools, selectedToolId, issueToolIds]);

  const eventToCanvas = (event: React.PointerEvent<HTMLCanvasElement>): Vec2 => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  return (
    <canvas
      ref={canvasRef}
      className="layout-canvas"
      onPointerDown={(event) => {
        const canvas = canvasRef.current;
        if (!canvas) {
          return;
        }
        const pt = eventToCanvas(event);
        const world = canvasToWorld(
          pt,
          widthMm,
          depthMm,
          canvas.width,
          canvas.height,
          28,
        );
        let hit: Tool | null = null;
        for (const tool of [...tools].reverse()) {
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
        const world = canvasToWorld(
          eventToCanvas(event),
          widthMm,
          depthMm,
          canvas.width,
          canvas.height,
          28,
        );
        onMove(drag.toolId, {
          ...drag.origin,
          translation: {
            x: drag.origin.translation.x + (world.x - drag.start.x),
            y: drag.origin.translation.y + (world.y - drag.start.y),
          },
        });
      }}
      onPointerUp={() => {
        if (dragRef.current) {
          dragRef.current = null;
          onMoveEnd?.();
        }
      }}
      onPointerCancel={() => {
        if (dragRef.current) {
          dragRef.current = null;
          onMoveEnd?.();
        }
      }}
    />
  );
}
