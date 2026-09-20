import { icons as lucideIcons } from "@iconify-json/lucide";
import {
  getIconData,
  iconToHTML,
  iconToSVG,
  replaceIDs,
} from "@iconify/utils";
import {
  DEFAULT_ITEM_LIBRARY_ICON,
  type ItemDraft,
} from "@gridfinity-studio/labels";

const FALLBACK_ITEM_ICON = "/labels/hardware/item.svg";

/** Common workshop / storage icons shown before the user types a search. */
export const SUGGESTED_ITEM_ICONS = [
  "package",
  "box",
  "boxes",
  "archive",
  "folder",
  "wrench",
  "screwdriver",
  "hammer",
  "drill",
  "cog",
  "settings-2",
  "cpu",
  "circuit-board",
  "memory-stick",
  "hard-drive",
  "sd-card",
  "usb",
  "cable",
  "plug",
  "battery",
  "battery-charging",
  "lightbulb",
  "flashlight",
  "magnet",
  "scissors",
  "ruler",
  "pencil",
  "pen-tool",
  "paintbrush",
  "camera",
  "printer",
  "headphones",
  "mic",
  "speaker",
  "watch",
  "glasses",
  "shirt",
  "key",
  "lock",
  "shield",
  "flame",
  "droplet",
  "thermometer",
  "gauge",
  "car",
  "bike",
  "plane",
  "ship",
  "anchor",
  "leaf",
  "flower-2",
  "bone",
  "pill",
  "stethoscope",
  "book",
  "notebook",
  "file",
  "clipboard-list",
  "tag",
  "tags",
  "barcode",
  "qr-code",
  "toy-brick",
  "puzzle",
  "gamepad-2",
  "dumbbell",
  "utensils",
  "coffee",
  "wine",
  "cooking-pot",
] as const;

const ALL_ICON_NAMES = Object.keys(lucideIcons.icons).sort((a, b) =>
  a.localeCompare(b),
);

const suggestedAvailable = SUGGESTED_ITEM_ICONS.filter((name) =>
  Boolean(lucideIcons.icons[name]),
);

export function searchLibraryIcons(query: string, limit = 96): string[] {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, "-");
  if (!normalized) {
    return suggestedAvailable.slice(0, limit);
  }
  const matches = ALL_ICON_NAMES.filter((name) => name.includes(normalized));
  matches.sort((a, b) => {
    const aStarts = a.startsWith(normalized) ? 0 : 1;
    const bStarts = b.startsWith(normalized) ? 0 : 1;
    if (aStarts !== bStarts) {
      return aStarts - bStarts;
    }
    return a.length - b.length || a.localeCompare(b);
  });
  return matches.slice(0, limit);
}

export function libraryIconSvg(name: string): string | null {
  const data = getIconData(lucideIcons, name);
  if (!data) {
    return null;
  }
  const rendered = iconToSVG(data, { height: "64px" });
  const body = replaceIDs(rendered.body).replaceAll("currentColor", "#111111");
  return iconToHTML(body, rendered.attributes);
}

export function libraryIconDataUrl(name: string): string | null {
  const svg = libraryIconSvg(name);
  if (!svg) {
    return null;
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function itemIconHref(draft: ItemDraft): string {
  if (draft.iconMode === "upload" && draft.uploadIconDataUrl.trim()) {
    return draft.uploadIconDataUrl.trim();
  }
  const libraryName = draft.libraryIcon.trim() || DEFAULT_ITEM_LIBRARY_ICON;
  return libraryIconDataUrl(libraryName) ?? FALLBACK_ITEM_ICON;
}

const MAX_UPLOAD_BYTES = 1_500_000;

export async function readIconUpload(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file (SVG, PNG, JPEG, or WebP).");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Icon files must be 1.5 MB or smaller.");
  }
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string" || !result.startsWith("data:image/")) {
        reject(new Error("Could not read that image."));
        return;
      }
      resolve(result);
    };
    reader.readAsDataURL(file);
  });
}
