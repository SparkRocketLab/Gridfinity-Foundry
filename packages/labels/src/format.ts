import { isCoarseMetricPitch } from "./threads.js";
import type { LabelContent, UnitSystem } from "./types.js";

const FRACTIONS: Array<[number, string]> = [
  [0.0625, "1/16"],
  [0.125, "1/8"],
  [0.1875, "3/16"],
  [0.25, "1/4"],
  [0.3125, "5/16"],
  [0.375, "3/8"],
  [0.4375, "7/16"],
  [0.5, "1/2"],
  [0.5625, "9/16"],
  [0.625, "5/8"],
  [0.75, "3/4"],
  [0.875, "7/8"],
];

export function formatImperialLength(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "";
  }
  if (/[\/"]/.test(trimmed)) {
    return trimmed.replace(/"$/, "");
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value <= 0) {
    return trimmed;
  }
  const whole = Math.floor(value + 1e-9);
  const frac = value - whole;
  if (frac < 1e-6) {
    return String(whole);
  }
  const match = FRACTIONS.find(([amount]) => Math.abs(amount - frac) < 0.02);
  if (!match) {
    return trimmed;
  }
  return whole > 0 ? `${whole}-${match[1]}` : match[1];
}

export type FastenerTitleInput = {
  system: UnitSystem;
  size: string;
  pitch: string;
  length: string;
  needsLength: boolean;
};

export function formatFastenerTitle(input: FastenerTitleInput): string {
  const size = input.size.trim();
  if (!size) {
    return "";
  }
  const pitch = input.pitch.trim();
  const length = input.length.trim();
  if (input.system === "imperial") {
    const sized = pitch ? `${size}-${pitch}` : size;
    if (!input.needsLength || !length) {
      return sized;
    }
    return `${sized} × ${formatImperialLength(length)}"`;
  }
  const showPitch = Boolean(pitch) && !isCoarseMetricPitch(size, pitch);
  const sized = showPitch ? `${size} × ${pitch}` : size;
  if (!input.needsLength || !length) {
    return sized;
  }
  return `${sized} × ${formatMetricLength(length)}`;
}

export function formatMetricLength(raw: string): string {
  const trimmed = raw.trim().replace(/\s*mm$/i, "").trim();
  return trimmed ? `${trimmed}mm` : "";
}

export function slugifyFilename(value: string): string {
  return value
    .replace(/\s*×\s*/g, "x")
    .replace(/["']/g, "")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function labelExportFilename(content: LabelContent, count = 1): string {
  const sizeTag =
    content.media === "plate" ? "plate" : `${content.heightMm}mm`;
  const parts = [content.subtitle, content.title, sizeTag]
    .filter((part): part is string => Boolean(part && part.trim()))
    .map(slugifyFilename);
  const base = parts.join("-") || "label";
  const ext = content.media === "plate" ? "stl" : "png";
  if (count > 1) {
    return `${base}-batch-${count}.${ext}`;
  }
  return `${base}.${ext}`;
}

export function mmToPx(mm: number, dpi: number): number {
  return Math.max(1, Math.round((mm / 25.4) * dpi));
}
