import { encode } from "uqr";
import { mmToPx, type LabelContent } from "@gridfinity-studio/labels";
import { labelIconHref } from "./HardwareIcons";

export const LABEL_EXPORT_DPI = 300;

export type QrMatrix = {
  size: number;
  data: boolean[][];
};

export function qrMatrixFor(text: string | undefined): QrMatrix | null {
  if (!text?.trim()) {
    return null;
  }
  const result = encode(text.trim(), { ecc: "M", border: 1 });
  return { size: result.size, data: result.data };
}

export type LabelBoxes = {
  widthMm: number;
  heightMm: number;
  pad: number;
  icon?: { x: number; y: number; width: number; height: number };
  qr?: { x: number; y: number; size: number };
  title: { x: number; y: number; width: number; size: number };
  detail?: { x: number; y: number; width: number; size: number };
};

/** Approximate Source Sans 3 advance width in millimetres. */
export function estimateTextWidthMm(
  text: string,
  fontSizeMm: number,
  bold = false,
): number {
  if (!text) {
    return 0;
  }
  const average = bold ? 0.56 : 0.5;
  let units = 0;
  for (const ch of text) {
    if (ch === " ") {
      units += 0.2;
    } else if (ch === "." || ch === "," || ch === "-" || ch === "·") {
      units += 0.26;
    } else if (ch === "×" || ch === "x" || ch === "X") {
      units += 0.7;
    } else {
      units += average;
    }
  }
  return units * fontSizeMm;
}

let measureContext: CanvasRenderingContext2D | null | undefined;

function canvasTextWidthMm(
  text: string,
  fontSizeMm: number,
  bold: boolean,
): number | null {
  if (typeof document === "undefined") {
    return null;
  }
  try {
    if (measureContext === undefined) {
      measureContext = document.createElement("canvas").getContext("2d");
    }
    if (!measureContext) {
      return null;
    }
    measureContext.font = `${bold ? 700 : 500} ${fontSizeMm}px "Source Sans 3", "Segoe UI", sans-serif`;
    const width = measureContext.measureText(text).width;
    const estimated = estimateTextWidthMm(text, fontSizeMm, bold);
    if (!Number.isFinite(width) || width <= 0) {
      return null;
    }
    if (width < estimated * 0.55 || width > estimated * 1.35) {
      return null;
    }
    return width;
  } catch {
    return null;
  }
}

function liveTextWidthMm(
  text: string,
  fontSizeMm: number,
  bold: boolean,
): number | null {
  if (typeof document === "undefined") {
    return null;
  }
  const key = `${bold ? "b" : "m"}:${fontSizeMm.toFixed(3)}:${text}`;
  const cached = liveWidthCache.get(key);
  if (cached != null) {
    return cached;
  }
  try {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("width", "200");
    svg.setAttribute("height", "40");
    svg.style.cssText =
      "position:absolute;left:-9999px;top:0;overflow:hidden;pointer-events:none";
    const el = document.createElementNS(ns, "text");
    el.setAttribute("font-size", String(fontSizeMm));
    el.setAttribute("font-weight", bold ? "700" : "500");
    el.setAttribute("font-family", 'Source Sans 3, "Segoe UI", sans-serif');
    el.textContent = text;
    svg.appendChild(el);
    document.body.appendChild(svg);
    const width = el.getComputedTextLength();
    svg.remove();
    if (!Number.isFinite(width) || width <= 0) {
      return null;
    }
    liveWidthCache.set(key, width);
    return width;
  } catch {
    return null;
  }
}

const liveWidthCache = new Map<string, number>();

export function textWidthMm(
  text: string,
  fontSizeMm: number,
  bold = false,
): number {
  return (
    liveTextWidthMm(text, fontSizeMm, bold) ??
    canvasTextWidthMm(text, fontSizeMm, bold) ??
    estimateTextWidthMm(text, fontSizeMm, bold)
  );
}

export function fitFontSize(
  text: string,
  maxWidthMm: number,
  desiredMm: number,
  minMm: number,
  bold = false,
): number {
  if (!text) {
    return desiredMm;
  }
  const needed = textWidthMm(text, desiredMm, bold);
  if (needed <= maxWidthMm) {
    return desiredMm;
  }
  return Math.max(minMm, desiredMm * (maxWidthMm / needed));
}

/** Scale type up or down so the glyph width matches the column. */
export function fillFontSize(
  text: string,
  targetWidthMm: number,
  maxMm: number,
  minMm: number,
  bold = false,
): number {
  if (!text) {
    return maxMm;
  }
  const neededAtMax = textWidthMm(text, maxMm, bold);
  if (neededAtMax <= 0) {
    return maxMm;
  }
  const sized = maxMm * (targetWidthMm / neededAtMax);
  return Math.min(maxMm, Math.max(minMm, sized));
}

export function labelBoxes(content: LabelContent): LabelBoxes {
  const widthMm = content.widthMm;
  const heightMm = content.heightMm;
  const pad = Math.max(0.7, heightMm * 0.12);
  const markSize = heightMm - pad * 2;
  const iconGap = pad * 0.7;
  const qr = content.qr
    ? { x: widthMm - pad - markSize, y: pad, size: markSize }
    : undefined;
  const textRight = qr ? qr.x - pad * 0.6 : widthMm - pad;
  const hasDetail = Boolean(content.subtitle || content.note);
  const preferredTitle = content.icon
    ? heightMm * 0.36
    : hasDetail
      ? heightMm * 0.42
      : heightMm * 0.5;
  const maxTitle = content.icon
    ? heightMm * 0.36
    : hasDetail
      ? heightMm * 0.5
      : heightMm * 0.62;
  const desiredDetail = heightMm * 0.2;
  const hardMinTitle = heightMm * 0.16;
  const hardMinDetail = heightMm * 0.1;
  const detail = hasDetail ? detailLine(content) : "";
  const safety = 0.15;

  const iconCeil = content.icon
    ? content.icon === "item"
      ? markSize
      : Math.min(widthMm * 0.52, markSize * 2.4)
    : 0;
  const iconFloor = content.icon
    ? content.icon === "item"
      ? markSize * 0.75
      : Math.max(markSize * 1.0, widthMm * 0.3)
    : 0;

  const columnFor = (iconWidth: number) => {
    const x = content.icon ? pad + iconWidth + iconGap : pad;
    return { x, width: Math.max(2.5, textRight - x) };
  };

  let iconWidth = iconCeil;
  let column = columnFor(iconWidth);
  const targetWidth = () => Math.max(2, column.width - safety);

  if (content.icon) {
    const neededPreferred =
      textWidthMm(content.title, preferredTitle, true) + safety;
    const iconForPreferred = textRight - pad - iconGap - neededPreferred;
    iconWidth = Math.min(iconCeil, Math.max(iconFloor, iconForPreferred));
    column = columnFor(iconWidth);
  }

  let titleSize = fillFontSize(
    content.title,
    targetWidth(),
    maxTitle,
    hardMinTitle,
    true,
  );
  if (content.icon && titleSize <= hardMinTitle + 0.01 && iconWidth > iconFloor) {
    const overflow = textWidthMm(content.title, titleSize, true) - targetWidth();
    if (overflow > 0.05) {
      iconWidth = Math.max(iconFloor, iconWidth - overflow);
      column = columnFor(iconWidth);
      titleSize = fillFontSize(
        content.title,
        targetWidth(),
        maxTitle,
        hardMinTitle,
        true,
      );
    }
  }

  const detailSize = hasDetail
    ? fitFontSize(detail, targetWidth(), desiredDetail, hardMinDetail, false)
    : desiredDetail;

  const titleY = hasDetail
    ? pad + titleSize * 0.95
    : heightMm / 2 + titleSize * 0.35;
  const icon = content.icon
    ? { x: pad, y: pad, width: iconWidth, height: markSize }
    : undefined;

  return {
    widthMm,
    heightMm,
    pad,
    icon,
    qr,
    title: { x: column.x, y: titleY, width: column.width, size: titleSize },
    detail: hasDetail
      ? {
          x: column.x,
          y: Math.min(titleY + detailSize * 1.25, heightMm - pad * 0.35),
          width: column.width,
          size: detailSize,
        }
      : undefined,
  };
}

export function detailLine(content: LabelContent): string {
  return [content.subtitle, content.note].filter(Boolean).join("  ·  ");
}

function fillTextFitted(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  width: number,
) {
  const actual = ctx.measureText(text).width;
  if (actual <= 0) {
    ctx.fillText(text, x, y);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(width / actual, 1);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();

function loadUrlImage(url: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(url);
  if (cached) {
    return cached;
  }
  const pending = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Failed to load ${url}`));
    image.src = url;
  });
  imageCache.set(url, pending);
  return pending;
}

export async function rasterizeLabel(
  content: LabelContent,
  dpi = LABEL_EXPORT_DPI,
): Promise<HTMLCanvasElement> {
  const boxes = labelBoxes(content);
  const widthPx = mmToPx(content.widthMm, dpi);
  const heightPx = mmToPx(content.heightMm, dpi);
  const scale = widthPx / content.widthMm;
  const canvas = document.createElement("canvas");
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas is not available");
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, widthPx, heightPx);
  ctx.fillStyle = "#111111";
  ctx.textBaseline = "alphabetic";

  if (boxes.icon && content.icon) {
    const href = labelIconHref(content);
    if (href) {
      const icon = await loadUrlImage(href);
      const boxX = boxes.icon.x * scale;
      const boxY = boxes.icon.y * scale;
      const boxW = boxes.icon.width * scale;
      const boxH = boxes.icon.height * scale;
      const fit = Math.min(boxW / icon.width, boxH / icon.height);
      const drawW = icon.width * fit;
      const drawH = icon.height * fit;
      ctx.drawImage(
        icon,
        boxX + (boxW - drawW) / 2,
        boxY + (boxH - drawH) / 2,
        drawW,
        drawH,
      );
    }
  }

  ctx.font = `700 ${boxes.title.size * scale}px "Source Sans 3", "Segoe UI", sans-serif`;
  fillTextFitted(
    ctx,
    content.title,
    boxes.title.x * scale,
    boxes.title.y * scale,
    Math.max(1, (boxes.title.width - 0.12) * scale),
  );

  if (boxes.detail) {
    ctx.font = `500 ${boxes.detail.size * scale}px "Source Sans 3", "Segoe UI", sans-serif`;
    ctx.fillStyle = "#222222";
    ctx.fillText(
      detailLine(content),
      boxes.detail.x * scale,
      boxes.detail.y * scale,
      boxes.detail.width * scale,
    );
  }

  const qr = qrMatrixFor(content.qr);
  if (qr && boxes.qr) {
    const cell = (boxes.qr.size * scale) / qr.size;
    ctx.fillStyle = "#111111";
    for (let y = 0; y < qr.size; y += 1) {
      for (let x = 0; x < qr.size; x += 1) {
        if (qr.data[y]?.[x]) {
          ctx.fillRect(
            boxes.qr.x * scale + x * cell,
            boxes.qr.y * scale + y * cell,
            Math.ceil(cell),
            Math.ceil(cell),
          );
        }
      }
    }
  }

  return canvas;
}

export async function labelsToPngBlob(
  contents: LabelContent[],
  dpi = LABEL_EXPORT_DPI,
): Promise<Blob> {
  if (contents.length === 0) {
    throw new Error("Nothing to export");
  }
  const tiles = await Promise.all(contents.map((content) => rasterizeLabel(content, dpi)));
  const height = tiles[0]!.height;
  const width = tiles.reduce((sum, tile) => sum + tile.width, 0);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas is not available");
  }
  let x = 0;
  for (const tile of tiles) {
    ctx.drawImage(tile, x, 0);
    x += tile.width;
  }
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) {
    throw new Error("PNG export failed");
  }
  return blob;
}
