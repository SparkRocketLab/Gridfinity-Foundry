import type { Vec2 } from "@gridfinity-studio/document";

export type PaperPresetId = "letter" | "a4";

export type PaperPreset = {
  id: PaperPresetId;
  name: string;
  widthMm: number;
  heightMm: number;
};

export const PAPER_PRESETS: PaperPreset[] = [
  { id: "letter", name: "Letter", widthMm: 215.9, heightMm: 279.4 },
  { id: "a4", name: "A4", widthMm: 210, heightMm: 297 },
];

export function paperPreset(id: PaperPresetId): PaperPreset {
  const found = PAPER_PRESETS.find((p) => p.id === id);
  if (!found) {
    throw new Error(`Unknown paper preset ${id}`);
  }
  return found;
}

/** Destination quad in mm, origin at bottom-left, Y up. */
export function paperWorldCorners(preset: PaperPreset): Vec2[] {
  return [
    { x: 0, y: 0 },
    { x: preset.widthMm, y: 0 },
    { x: preset.widthMm, y: preset.heightMm },
    { x: 0, y: preset.heightMm },
  ];
}
