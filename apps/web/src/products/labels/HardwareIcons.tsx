import type { HardwareKind } from "@gridfinity-studio/labels";
import {
  HARDWARE_IMAGE_BY_KIND,
  HARDWARE_IMAGE_BY_STANDARD,
} from "./hardwareImages";

const HARDWARE_IMAGE_BASE = "/labels/hardware";

export function hardwareImageUrl(
  kind: HardwareKind | "item",
  standardId?: string,
): string {
  if (kind === "item") {
    return `${HARDWARE_IMAGE_BASE}/item.svg`;
  }
  const file =
    (standardId ? HARDWARE_IMAGE_BY_STANDARD[standardId] : undefined) ??
    HARDWARE_IMAGE_BY_KIND[kind];
  return `${HARDWARE_IMAGE_BASE}/${file}`;
}

export function HardwareGlyph({
  kind,
  standardId,
}: {
  kind: HardwareKind | "item";
  standardId?: string;
}) {
  return (
    <img
      className="label-hw-icon"
      src={hardwareImageUrl(kind, standardId)}
      alt=""
      draggable={false}
    />
  );
}
