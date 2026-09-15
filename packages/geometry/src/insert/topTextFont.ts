import { loadFont } from "replicad";
import { ensureTopTextMetricsFont } from "@gridfinity-studio/gridfinity";

const FONT_FAMILY = "Overpass";
const FONT_FILE = "Overpass-Regular.ttf";
let runtimeReady: Promise<string> | null = null;

async function fontBytes(): Promise<ArrayBuffer> {
  if (typeof fetch === "function") {
    try {
      const response = await fetch(`/fonts/${FONT_FILE}`);
      if (response.ok) {
        return await response.arrayBuffer();
      }
    } catch {
      // Fall through to filesystem (Node / vitest).
    }
  }
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const { dirname, join } = await import("node:path");
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    join(here, `../../assets/fonts/${FONT_FILE}`),
    join(here, `../../../assets/fonts/${FONT_FILE}`),
    join(here, `../../../gridfinity/assets/fonts/${FONT_FILE}`),
  ];
  for (const path of candidates) {
    try {
      const buf = await readFile(path);
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    } catch {
      // try next
    }
  }
  throw new Error("Overpass font not found");
}

/**
 * Load the emboss font for both replicad solids and layout/mesh glyph metrics.
 */
export async function ensureTopTextFont(): Promise<string> {
  if (!runtimeReady) {
    runtimeReady = (async () => {
      const bytes = await fontBytes();
      await Promise.all([
        ensureTopTextMetricsFont(bytes),
        loadFont(bytes.slice(0), FONT_FAMILY),
      ]);
      return FONT_FAMILY;
    })();
  }
  return runtimeReady;
}

export { FONT_FAMILY as TOP_TEXT_FONT_FAMILY };
