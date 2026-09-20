import { standardById } from "./catalog.js";
import { formatFastenerTitle } from "./format.js";
import { labelFaceSizeMm } from "./plateSize.js";
import { formatResistance, formatResistorSubtitle } from "./resistors.js";
import type {
  FastenerStandard,
  LabelContent,
  LabelDraft,
  StandardLine,
} from "./types.js";

function faceFromDraft(draft: LabelDraft): Pick<
  LabelContent,
  "widthMm" | "heightMm" | "media" | "cornerRadiusMm" | "thicknessMm"
> {
  const face = labelFaceSizeMm(draft.settings);
  return {
    widthMm: face.widthMm,
    heightMm: face.heightMm,
    media: draft.settings.media,
    cornerRadiusMm: face.cornerRadiusMm,
    thicknessMm: face.thicknessMm,
  };
}

export function labelIsReady(draft: LabelDraft): boolean {
  return composeLabelContent(draft) !== null;
}

export function coerceStandardLine(
  standard: FastenerStandard,
  line: StandardLine,
): StandardLine {
  if (line === "none" || line === "name") {
    return line;
  }
  if (line === "din") {
    return standard.din ? "din" : standard.iso ? "iso" : "name";
  }
  return standard.iso ? "iso" : standard.din ? "din" : "name";
}

export function standardSubtitle(
  standard: FastenerStandard,
  line: StandardLine,
): string | undefined {
  if (line === "none") {
    return undefined;
  }
  if (line === "din") {
    return standard.din ?? (standard.catalog === "common" ? standard.designation : standard.iso);
  }
  if (line === "iso") {
    return standard.iso ?? (standard.catalog === "common" ? standard.designation : standard.din);
  }
  return standard.catalog === "common" ? standard.designation : standard.description;
}

export function composeLabelContent(draft: LabelDraft): LabelContent | null {
  if (draft.kind === "item") {
    const title = draft.title.trim();
    if (!title) {
      return null;
    }
    const note = draft.note.trim();
    const qr = draft.settings.showQr ? draft.qr.trim() : "";
    const plate = draft.settings.media === "plate";
    return {
      title,
      note: note || undefined,
      icon: !plate && draft.settings.showIcon ? "item" : undefined,
      qr: qr || undefined,
      ...faceFromDraft(draft),
    };
  }

  if (draft.kind === "resistor") {
    const title = formatResistance(draft.resistance);
    if (!title) {
      return null;
    }
    const note = draft.note.trim();
    const qr = draft.settings.showQr ? draft.qr.trim() : "";
    const subtitle = formatResistorSubtitle({
      package: draft.package,
      wattage: draft.wattage,
      tolerance: draft.tolerance,
    });
    const plate = draft.settings.media === "plate";
    return {
      title,
      subtitle: subtitle || undefined,
      note: note || undefined,
      icon: !plate && draft.settings.showIcon ? draft.package : undefined,
      qr: qr || undefined,
      ...faceFromDraft(draft),
    };
  }

  if (!draft.standardId || !draft.size.trim()) {
    return null;
  }
  const standard = standardById(draft.standardId);
  if (!standard) {
    return null;
  }
  if (standard.needsLength && !draft.length.trim()) {
    return null;
  }
  const title = formatFastenerTitle({
    system: draft.system,
    size: draft.size,
    pitch: draft.pitch,
    length: draft.length,
    needsLength: standard.needsLength,
  });
  if (!title) {
    return null;
  }
  const note = draft.note.trim();
  const qr = draft.settings.showQr ? draft.qr.trim() : "";
  const plate = draft.settings.media === "plate";
  return {
    title,
    subtitle: standardSubtitle(standard, draft.settings.standardLine),
    note: note || undefined,
    icon: !plate && draft.settings.showIcon ? standard.kind : undefined,
    standardId: standard.id,
    qr: qr || undefined,
    ...faceFromDraft(draft),
  };
}
