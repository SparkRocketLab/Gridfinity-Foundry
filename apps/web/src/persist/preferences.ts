import {
  BUILD_PLATE_CUSTOM_ID,
  BUILD_PLATE_PRESETS,
} from "@gridfinity-studio/gridfinity";
import type { FilamentType } from "@gridfinity-studio/exporters";
import type { LengthUnit } from "../units";
import { LibraryVersionError, newerLibraryMessage } from "./libraryVersion";

export const PREFERENCES_SCHEMA_VERSION = 1;
export const PREFERENCES_STORAGE_KEY = "gridfinity-studio-preferences";
export const DEFAULT_BASE_COLOR = "#a3a3a3";
export const DEFAULT_INSERT_COLOR = "#ffffff";

export type FilamentId = "pla" | "petg";

export type StudioPreferences = {
  schemaVersion: number;
  filament: FilamentId;
  /** Preset id, `"custom"`, or null when new designs keep the built-in bed size. */
  printerId: string | null;
  printerWidthMm: number | null;
  printerDepthMm: number | null;
  lengthUnit: LengthUnit;
  /** Default body color for bins, plates, and cutouts. */
  baseColor: string;
  /** Default cutout-floor color. */
  insertColor: string;
};

export type KeyValueStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export function defaultPreferences(): StudioPreferences {
  return {
    schemaVersion: PREFERENCES_SCHEMA_VERSION,
    filament: "pla",
    printerId: null,
    printerWidthMm: null,
    printerDepthMm: null,
    lengthUnit: "mm",
    baseColor: DEFAULT_BASE_COLOR,
    insertColor: DEFAULT_INSERT_COLOR,
  };
}

export function normalizeHexColor(
  value: unknown,
  fallback: string,
): string {
  if (typeof value !== "string") {
    return fallback;
  }
  const raw = value.trim().replace(/^#/, "");
  const full =
    raw.length === 3
      ? raw
          .split("")
          .map((part) => part + part)
          .join("")
      : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return fallback;
  }
  return `#${full.toLowerCase()}`;
}

export function filamentExportName(filament: FilamentId): FilamentType {
  return filament === "petg" ? "PETG" : "PLA";
}

export function migratePreferences(input: unknown): StudioPreferences {
  const defaults = defaultPreferences();
  if (input == null) {
    return defaults;
  }
  if (typeof input !== "object") {
    throw new Error("Preferences are not valid");
  }
  const raw = input as Record<string, unknown>;
  const version = typeof raw.schemaVersion === "number" ? raw.schemaVersion : 0;
  if (version > PREFERENCES_SCHEMA_VERSION) {
    throw new LibraryVersionError(
      newerLibraryMessage(version, PREFERENCES_SCHEMA_VERSION),
    );
  }
  const filament = raw.filament === "petg" ? "petg" : "pla";
  const lengthUnit = raw.lengthUnit === "in" ? "in" : "mm";
  const printerId =
    raw.printerId === null || raw.printerId === undefined
      ? null
      : typeof raw.printerId === "string"
        ? raw.printerId
        : null;
  const printerWidthMm =
    typeof raw.printerWidthMm === "number" ? raw.printerWidthMm : null;
  const printerDepthMm =
    typeof raw.printerDepthMm === "number" ? raw.printerDepthMm : null;
  return {
    schemaVersion: PREFERENCES_SCHEMA_VERSION,
    filament,
    printerId,
    printerWidthMm,
    printerDepthMm,
    lengthUnit,
    baseColor: normalizeHexColor(raw.baseColor, DEFAULT_BASE_COLOR),
    insertColor: normalizeHexColor(raw.insertColor, DEFAULT_INSERT_COLOR),
  };
}

export function previewColorsFromPreferences(
  preferences: StudioPreferences = readPreferences(),
): { baseColor: string; insertColor: string } {
  return {
    baseColor: preferences.baseColor,
    insertColor: preferences.insertColor,
  };
}

export function readPreviewColors(): {
  baseColor: string;
  insertColor: string;
} {
  try {
    return previewColorsFromPreferences(readPreferences());
  } catch {
    return previewColorsFromPreferences(defaultPreferences());
  }
}

function browserStorage(): KeyValueStore | null {
  if (typeof localStorage === "undefined") {
    return null;
  }
  return localStorage;
}

export function readPreferences(
  storage: KeyValueStore | null = browserStorage(),
): StudioPreferences {
  if (!storage) {
    return defaultPreferences();
  }
  try {
    const raw = storage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) {
      return defaultPreferences();
    }
    return migratePreferences(JSON.parse(raw) as unknown);
  } catch (error) {
    if (error instanceof LibraryVersionError) {
      throw error;
    }
    return defaultPreferences();
  }
}

export function writePreferences(
  preferences: StudioPreferences,
  storage: KeyValueStore | null = browserStorage(),
): void {
  if (!storage) {
    return;
  }
  storage.setItem(
    PREFERENCES_STORAGE_KEY,
    JSON.stringify({
      ...preferences,
      schemaVersion: PREFERENCES_SCHEMA_VERSION,
    }),
  );
}

export function buildPlateFromPreferences(
  preferences: StudioPreferences,
  fallbackMm: number,
): { widthMm: number; depthMm: number } {
  if (preferences.printerId === null) {
    return { widthMm: fallbackMm, depthMm: fallbackMm };
  }
  if (preferences.printerId === BUILD_PLATE_CUSTOM_ID) {
    return {
      widthMm: preferences.printerWidthMm ?? fallbackMm,
      depthMm: preferences.printerDepthMm ?? fallbackMm,
    };
  }
  const preset = BUILD_PLATE_PRESETS.find(
    (item) => item.id === preferences.printerId,
  );
  if (!preset) {
    return { widthMm: fallbackMm, depthMm: fallbackMm };
  }
  return { widthMm: preset.widthMm, depthMm: preset.depthMm };
}
