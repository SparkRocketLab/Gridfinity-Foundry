import type {
  HardwareKind,
  LabelContent,
  LabelIconKind,
  ResistorPackage,
} from "@gridfinity-studio/labels";
import { isResistorPackage } from "@gridfinity-studio/labels";
import {
  HARDWARE_IMAGE_BY_KIND,
  HARDWARE_IMAGE_BY_STANDARD,
} from "./hardwareImages";

const HARDWARE_IMAGE_BASE = "/labels/hardware";
const RESISTOR_IMAGE_BASE = "/labels/resistors";

export function resistorImageUrl(pkg: ResistorPackage): string {
  return `${RESISTOR_IMAGE_BASE}/${pkg}.svg`;
}

export function hardwareImageUrl(
  kind: LabelIconKind,
  standardId?: string,
): string {
  if (kind === "item") {
    return `${HARDWARE_IMAGE_BASE}/item.svg`;
  }
  if (isResistorPackage(kind)) {
    return resistorImageUrl(kind);
  }
  const file =
    (standardId ? HARDWARE_IMAGE_BY_STANDARD[standardId] : undefined) ??
    HARDWARE_IMAGE_BY_KIND[kind];
  return `${HARDWARE_IMAGE_BASE}/${file}`;
}

export function labelIconHref(
  content: Pick<LabelContent, "icon" | "iconHref" | "standardId">,
): string | null {
  if (!content.icon) {
    return null;
  }
  if (content.iconHref) {
    return content.iconHref;
  }
  return hardwareImageUrl(content.icon, content.standardId);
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
