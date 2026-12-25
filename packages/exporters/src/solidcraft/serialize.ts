import { strToU8, zipSync } from "fflate";
import type { SolidCraftBlob, SolidCraftDocument } from "./types.js";

export function packDesign(
  doc: SolidCraftDocument,
  blobs: SolidCraftBlob[] = [],
): Uint8Array {
  const files: Record<string, Uint8Array> = {
    "container.json": strToU8(
      `${JSON.stringify({ format: "solidcraft-container/1" })}\n`,
    ),
    "document.json": strToU8(`${JSON.stringify(doc)}\n`),
  };
  for (const blob of blobs) {
    files[blob.path] = blob.bytes;
  }
  return zipSync(files);
}

export function packSegmentZip(
  segments: Array<{ name: string; bytes: Uint8Array }>,
): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const used = new Set<string>();
  for (const segment of segments) {
    let name = segment.name;
    let suffix = 2;
    while (used.has(name)) {
      name = segment.name.replace(/\.sc$/i, `-${suffix}.sc`);
      suffix += 1;
    }
    used.add(name);
    files[name] = segment.bytes;
  }
  return zipSync(files);
}
