import { useEffect, useRef, useState } from "react";
import { useStudioTheme } from "../../studio/ThemeProvider";
import { themeColor } from "../../studio/theme";
import type {
  Calibration,
  Tool,
  Transform2D,
  Vec2,
} from "@gridfinity-studio/document";
import { applyTransform2D, offsetPolygon } from "@gridfinity-studio/document";
import { isFingerNotch, isTopText, topTextGlyphContours, TOP_TEXT_SIZE_DEFAULT_MM, clampTopTextSizeMm } from "@gridfinity-studio/gridfinity";
import {
  cutoutBitmapCanvas,
  cutoutDrawTransform,
  readImageBuffer,
  shouldOverlayToolPhoto,
  toolPhotoSignature,
  warpToolCutout,
} from "./layoutToolPhoto";

const PAD = 28;
const HANDLE_SIZE = 7;
const HANDLE_HIT = 11;

type LayoutHandle = { id: string; point: Vec2 };

/** One printable tile in full-bin world coordinates (mm). */
export type LayoutSplitTile = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** e.g. "1 of 2" */
  label: string;
  /** Outer edges that keep a stacking lip; cut faces are omitted. */
  lipSides?: {
    west: boolean;
    east: boolean;
    south: boolean;
    north: boolean;
  };
};

type CachedToolCutout = {
  signature: string;
  canvas: HTMLCanvasElement;
  originX: number;
  originY: number;
  mmPerPx: number;
};

type LayoutCanvasProps = {
  widthMm: number;
  depthMm: number;
  unitsX: number;
  unitsY: number;
  /** Inset (mm) from each part outer edge for the stacking-lip inner edge. */
  lipInsetMm?: number;
  /** When set (2+ tiles), draw split seams, part labels, and per-tile lip. */
  splitTiles?: LayoutSplitTile[];
  tools: Tool[];
  selectedToolId: string | null;
  issueToolIds?: ReadonlySet<string>;
  warnToolIds?: ReadonlySet<string>;
  drawing?: boolean;
  previewOutline?: Vec2[] | null;
  handles?: LayoutHandle[];
  photoAssetId?: string | null;
  photoUrl?: string | null;
  photoSource?: CanvasImageSource | null;
  photoWidth?: number;
  photoHeight?: number;
  calibration?: Calibration;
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
  clearanceMm: number,
): Vec2[][] {
  return tool.outlines.map((outline) =>
    offsetPolygon(
      outline.points.map((p) => applyTransform2D(p, tool.transform)),
      clearanceMm,
    ).map((p) => worldToCanvas(p, widthMm, depthMm, canvasW, canvasH, PAD)),
  );
}

function pathRings(ctx: CanvasRenderingContext2D, rings: Vec2[][]) {
  ctx.beginPath();
  for (const ring of rings) {
    if (ring.length < 2) {
      continue;
    }
    ctx.moveTo(ring[0]!.x, ring[0]!.y);
    for (const p of ring.slice(1)) {
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
  }
}

function hitToolsInOrder(tools: Tool[]): Tool[] {
  const traces = tools.filter((tool) => !isFingerNotch(tool));
  const notches = tools.filter((tool) => isFingerNotch(tool));
  return [...traces].reverse().concat([...notches].reverse());
}

export function LayoutCanvas({
  widthMm,
  depthMm,
  unitsX,
  unitsY,
  lipInsetMm = 0,
  splitTiles = [],
  tools,
  selectedToolId,
  issueToolIds,
  warnToolIds,
  drawing = false,
  previewOutline,
  handles = [],
  photoAssetId = null,
  photoUrl = null,
  photoSource = null,
  photoWidth = 0,
  photoHeight = 0,
  calibration,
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
  const { theme } = useStudioTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sizeRef = useRef({ w: 640, h: 480 });
  const dragRef = useRef<
    | { kind: "tool"; toolId: string; start: Vec2; origin: Transform2D }
    | { kind: "handle"; id: string }
    | { kind: "draw" }
    | null
  >(null);
  const cutoutsRef = useRef(new Map<string, CachedToolCutout>());
  const toolsRef = useRef(tools);
  const calibrationRef = useRef(calibration);
  toolsRef.current = tools;
  calibrationRef.current = calibration;
  const [photoBuffer, setPhotoBuffer] = useState<ReturnType<
    typeof readImageBuffer
  >>(null);
  const [cutoutGen, setCutoutGen] = useState(0);
  const overlaySignature = tools
    .filter(shouldOverlayToolPhoto)
    .map((tool) => toolPhotoSignature(tool))
    .join("|");
  const homographyKey = calibration?.homography?.join(",") ?? "";

  useEffect(() => {
    let cancelled = false;
    const apply = (source: CanvasImageSource) => {
      const buffer = readImageBuffer(
        source,
        photoWidth || 1,
        photoHeight || 1,
      );
      if (!cancelled) {
        setPhotoBuffer(buffer);
      }
    };
    if (photoSource) {
      apply(photoSource);
      return () => {
        cancelled = true;
      };
    }
    if (!photoUrl || photoWidth < 1 || photoHeight < 1) {
      setPhotoBuffer(null);
      return;
    }
    const img = new Image();
    img.onload = () => apply(img);
    img.onerror = () => {
      if (!cancelled) {
        setPhotoBuffer(null);
      }
    };
    img.src = photoUrl;
    return () => {
      cancelled = true;
    };
  }, [photoSource, photoUrl, photoWidth, photoHeight]);

  useEffect(() => {
    const next = new Map<string, CachedToolCutout>();
    const currentTools = toolsRef.current;
    const currentCalibration = calibrationRef.current;
    if (photoBuffer && photoAssetId) {
      for (const tool of currentTools) {
        if (
          !shouldOverlayToolPhoto(tool) ||
          tool.sourceAssetId !== photoAssetId
        ) {
          continue;
        }
        const signature = `${toolPhotoSignature(tool)}|${homographyKey}`;
        const prev = cutoutsRef.current.get(tool.id);
        if (prev && prev.signature === signature) {
          next.set(tool.id, prev);
          continue;
        }
        const warped = warpToolCutout({
          source: photoBuffer,
          imageToWorld: currentCalibration?.homography,
          outlines: tool.outlines,
        });
        if (!warped) {
          continue;
        }
        const canvas = cutoutBitmapCanvas(warped);
        if (!canvas) {
          continue;
        }
        next.set(tool.id, {
          signature,
          canvas,
          originX: warped.originX,
          originY: warped.originY,
          mmPerPx: warped.mmPerPx,
        });
      }
    }
    cutoutsRef.current = next;
    setCutoutGen((n) => n + 1);
  }, [photoBuffer, photoAssetId, overlaySignature, homographyKey]);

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
    const BIN_FILL = themeColor("--bin-fill", "#bcc0cc");
    const BIN_STROKE = themeColor("--bin-stroke", "#8c8fa1");
    const TOOL_FILL = themeColor("--tool-fill", "#eff1f5");
    const TOOL_STROKE = themeColor("--tool-stroke", "#4c4f69");
    const TOOL_SELECTED_FILL = themeColor("--tool-selected", "#e4e9fb");
    const NOTCH_FILL = themeColor("--notch-fill", "#ccd0da");
    const NOTCH_STROKE = themeColor("--notch-stroke", "#fe640b");
    const TEXT_FILL = themeColor("--glyph-fill", "rgba(64, 160, 43, 0.2)");
    const TEXT_STROKE = themeColor("--glyph-stroke", "#40a02b");
    const TEXT_SELECTED_FILL = themeColor("--glyph-selected", "rgba(64, 160, 43, 0.36)");
    const ISSUE_FILL = themeColor("--issue-fill", "rgba(210, 15, 57, 0.16)");
    const ISSUE_STROKE = themeColor("--issue-stroke", "#d20f39");
    const WARN_FILL = themeColor("--warn-fill", "rgba(223, 142, 29, 0.22)");
    const WARN_STROKE = themeColor("--warn-stroke", "#df8e1d");
    const SPLIT_STROKE = themeColor("--split-stroke", "#fe640b");
    const LIP_STROKE = themeColor("--lip-stroke", "rgba(108, 111, 133, 0.55)");
    const STAGE = themeColor("--stage", "#dce0e8");
    const GRID_LINE = themeColor("--grid-line", "rgba(108, 111, 133, 0.32)");
    const LABEL_INK = themeColor("--label-ink", "#5c5f77");
    const HANDLE = themeColor("--handle", "#eff1f5");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = STAGE;
    ctx.fillRect(0, 0, w, h);
    const origin = worldToCanvas({ x: 0, y: 0 }, widthMm, depthMm, w, h, PAD);
    const far = worldToCanvas({ x: widthMm, y: depthMm }, widthMm, depthMm, w, h, PAD);
    ctx.fillStyle = BIN_FILL;
    ctx.strokeStyle = BIN_STROKE;
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 3.5]);
    ctx.fillRect(origin.x, far.y, far.x - origin.x, origin.y - far.y);
    ctx.strokeRect(origin.x, far.y, far.x - origin.x, origin.y - far.y);
    ctx.setLineDash([]);

    ctx.strokeStyle = GRID_LINE;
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

    const drawLipRect = (minX: number, minY: number, maxX: number, maxY: number) => {
      if (lipInsetMm <= 0.05) {
        return;
      }
      const inset = Math.min(
        lipInsetMm,
        Math.max(0, (maxX - minX) / 2 - 0.5),
        Math.max(0, (maxY - minY) / 2 - 0.5),
      );
      if (inset <= 0.05) {
        return;
      }
      const a = worldToCanvas(
        { x: minX + inset, y: minY + inset },
        widthMm,
        depthMm,
        w,
        h,
        PAD,
      );
      const b = worldToCanvas(
        { x: maxX - inset, y: maxY - inset },
        widthMm,
        depthMm,
        w,
        h,
        PAD,
      );
      ctx.strokeStyle = LIP_STROKE;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(a.x, b.y, b.x - a.x, a.y - b.y);
      ctx.setLineDash([]);
    };

    const drawLipOnSides = (
      minX: number,
      minY: number,
      maxX: number,
      maxY: number,
      sides: {
        west: boolean;
        east: boolean;
        south: boolean;
        north: boolean;
      },
    ) => {
      if (lipInsetMm <= 0.05) {
        return;
      }
      const inset = Math.min(
        lipInsetMm,
        Math.max(0, (maxX - minX) / 2 - 0.5),
        Math.max(0, (maxY - minY) / 2 - 0.5),
      );
      if (inset <= 0.05) {
        return;
      }
      const x0 = minX + inset;
      const x1 = maxX - inset;
      const y0 = minY + inset;
      const y1 = maxY - inset;
      const stroke = (ax: number, ay: number, bx: number, by: number) => {
        const a = worldToCanvas({ x: ax, y: ay }, widthMm, depthMm, w, h, PAD);
        const b = worldToCanvas({ x: bx, y: by }, widthMm, depthMm, w, h, PAD);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      };
      ctx.strokeStyle = LIP_STROKE;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      if (sides.south) {
        const ax = sides.west ? x0 : minX;
        const bx = sides.east ? x1 : maxX;
        stroke(ax, y0, bx, y0);
      }
      if (sides.east) {
        const ay = sides.south ? y0 : minY;
        const by = sides.north ? y1 : maxY;
        stroke(x1, ay, x1, by);
      }
      if (sides.north) {
        const ax = sides.east ? x1 : maxX;
        const bx = sides.west ? x0 : minX;
        stroke(ax, y1, bx, y1);
      }
      if (sides.west) {
        const ay = sides.north ? y1 : maxY;
        const by = sides.south ? y0 : minY;
        stroke(x0, ay, x0, by);
      }
      ctx.setLineDash([]);
    };

    if (splitTiles.length > 1) {
      for (const tile of splitTiles) {
        if (tile.lipSides) {
          drawLipOnSides(
            tile.minX,
            tile.minY,
            tile.maxX,
            tile.maxY,
            tile.lipSides,
          );
        } else {
          drawLipRect(tile.minX, tile.minY, tile.maxX, tile.maxY);
        }
      }

      ctx.strokeStyle = SPLIT_STROKE;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      const xCuts = new Set<number>();
      const yCuts = new Set<number>();
      for (const tile of splitTiles) {
        if (tile.minX > 1e-6) {
          xCuts.add(Math.round(tile.minX * 1000) / 1000);
        }
        if (tile.minY > 1e-6) {
          yCuts.add(Math.round(tile.minY * 1000) / 1000);
        }
      }
      for (const x of xCuts) {
        const a = worldToCanvas({ x, y: 0 }, widthMm, depthMm, w, h, PAD);
        const b = worldToCanvas({ x, y: depthMm }, widthMm, depthMm, w, h, PAD);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      for (const y of yCuts) {
        const a = worldToCanvas({ x: 0, y }, widthMm, depthMm, w, h, PAD);
        const b = worldToCanvas({ x: widthMm, y }, widthMm, depthMm, w, h, PAD);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      ctx.fillStyle = SPLIT_STROKE;
      ctx.font = "600 12px 'Source Sans 3', sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      for (const tile of splitTiles) {
        const corner = worldToCanvas(
          { x: tile.minX, y: tile.maxY },
          widthMm,
          depthMm,
          w,
          h,
          PAD,
        );
        ctx.fillText(tile.label, corner.x + 6, corner.y + 5);
      }
    } else {
      drawLipRect(0, 0, widthMm, depthMm);
    }

    ctx.fillStyle = LABEL_INK;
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
      const notch = isFingerNotch(tool);
      if (isTopText(tool)) {
        const content = tool.topText?.content ?? tool.name;
        const sizeMm = clampTopTextSizeMm(
          tool.topText?.sizeMm ?? TOP_TEXT_SIZE_DEFAULT_MM,
        );
        const contours = topTextGlyphContours(content, sizeMm);
        const fill = issue
          ? ISSUE_FILL
          : warn
            ? WARN_FILL
            : selected
              ? TEXT_SELECTED_FILL
              : TEXT_FILL;
        const stroke = issue
          ? ISSUE_STROKE
          : warn
            ? WARN_STROKE
            : TEXT_STROKE;
        ctx.beginPath();
        for (const contour of contours) {
          const outer = contour.outer.map((p) =>
            worldToCanvas(
              applyTransform2D(p, tool.transform),
              widthMm,
              depthMm,
              w,
              h,
              PAD,
            ),
          );
          if (outer.length < 2) {
            continue;
          }
          ctx.moveTo(outer[0]!.x, outer[0]!.y);
          for (const p of outer.slice(1)) {
            ctx.lineTo(p.x, p.y);
          }
          ctx.closePath();
          for (const hole of contour.holes) {
            const holeRing = hole.map((p) =>
              worldToCanvas(
                applyTransform2D(p, tool.transform),
                widthMm,
                depthMm,
                w,
                h,
                PAD,
              ),
            );
            if (holeRing.length < 2) {
              continue;
            }
            ctx.moveTo(holeRing[0]!.x, holeRing[0]!.y);
            for (const p of holeRing.slice(1)) {
              ctx.lineTo(p.x, p.y);
            }
            ctx.closePath();
          }
        }
        ctx.fillStyle = fill;
        ctx.fill("evenodd");
        ctx.strokeStyle = stroke;
        ctx.lineWidth = selected || issue || warn ? 1.25 : 1;
        ctx.lineJoin = "round";
        ctx.setLineDash([]);
        ctx.stroke();
        return;
      }
      if (notch) {
        for (const ring of toolCanvasRing(
          tool,
          widthMm,
          depthMm,
          w,
          h,
          tool.clearanceMm ?? 0,
        )) {
          strokeRing(
            ctx,
            ring,
            warn ? WARN_FILL : NOTCH_FILL,
            issue ? ISSUE_STROKE : warn ? WARN_STROKE : NOTCH_STROKE,
            selected || issue || warn ? 1.25 : 1,
            true,
          );
        }
        return;
      }
      const offsetRings = toolCanvasRing(
        tool,
        widthMm,
        depthMm,
        w,
        h,
        tool.clearanceMm ?? 0,
      );
      const fill = issue
        ? ISSUE_FILL
        : warn
          ? WARN_FILL
          : selected
            ? TOOL_SELECTED_FILL
            : TOOL_FILL;
      const stroke = issue
        ? ISSUE_STROKE
        : warn
          ? WARN_STROKE
          : TOOL_STROKE;
      const lineWidth = selected || issue || warn ? 1.25 : 1;
      for (const ring of offsetRings) {
        strokeRing(ctx, ring, fill, stroke, lineWidth);
      }
      const cutout = cutoutsRef.current.get(tool.id);
      if (!cutout) {
        return;
      }
      const innerRings = toolCanvasRing(tool, widthMm, depthMm, w, h, 0);
      ctx.save();
      pathRings(ctx, innerRings);
      ctx.clip();
      const mapped = cutoutDrawTransform(cutout, tool.transform, (p) =>
        worldToCanvas(p, widthMm, depthMm, w, h, PAD),
      );
      ctx.setTransform(
        mapped.a * dpr,
        mapped.b * dpr,
        mapped.c * dpr,
        mapped.d * dpr,
        mapped.e * dpr,
        mapped.f * dpr,
      );
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(cutout.canvas, 0, 0);
      ctx.restore();
      for (const ring of offsetRings) {
        if (ring.length < 2) {
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(ring[0]!.x, ring[0]!.y);
        for (const p of ring.slice(1)) {
          ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.setLineDash([]);
        ctx.stroke();
      }
    };

    for (const tool of tools.filter((tool) => isFingerNotch(tool))) {
      drawTool(tool);
    }
    if (previewOutline && previewOutline.length >= 2) {
      const ring = previewOutline.map((p) =>
        worldToCanvas(p, widthMm, depthMm, w, h, PAD),
      );
      strokeRing(ctx, ring, NOTCH_FILL, NOTCH_STROKE, 1, true);
    }
    for (const tool of tools.filter((tool) => !isFingerNotch(tool))) {
      drawTool(tool);
    }

    for (const handle of handles) {
      const p = worldToCanvas(handle.point, widthMm, depthMm, w, h, PAD);
      ctx.fillStyle = HANDLE;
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
    splitTiles,
    tools,
    selectedToolId,
    issueToolIds,
    warnToolIds,
    previewOutline,
    handles,
    cutoutGen,
    theme,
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
