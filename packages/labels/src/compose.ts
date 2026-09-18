import { standardById } from "./catalog.js";
import { formatFastenerTitle } from "./format.js";
import type { LabelContent, LabelDraft } from "./types.js";

export function labelIsReady(draft: LabelDraft): boolean {
  return composeLabelContent(draft) !== null;
}

export function composeLabelContent(draft: LabelDraft): LabelContent | null {
  if (draft.kind === "item") {
    const title = draft.title.trim();
    if (!title) {
      return null;
    }
    const note = draft.note.trim();
    const qr = draft.settings.showQr ? draft.qr.trim() : "";
    return {
      title,
      note: note || undefined,
      icon: draft.settings.showIcon ? "item" : undefined,
      qr: qr || undefined,
      widthMm: draft.settings.widthMm,
      heightMm: draft.settings.heightMm,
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
  return {
    title,
    subtitle: draft.settings.showStandard ? standard.designation : undefined,
    note: note || undefined,
    icon: draft.settings.showIcon ? standard.kind : undefined,
    standardId: standard.id,
    qr: qr || undefined,
    widthMm: draft.settings.widthMm,
    heightMm: draft.settings.heightMm,
  };
}
