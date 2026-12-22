import { describe, expect, it } from "vitest";
import { BUILD_PLATE_CUSTOM_ID } from "@gridfinity-studio/gridfinity";
import { LibraryVersionError } from "./libraryVersion";
import {
  PREFERENCES_SCHEMA_VERSION,
  buildPlateFromPreferences,
  defaultPreferences,
  migratePreferences,
  readPreferences,
  writePreferences,
  type KeyValueStore,
} from "./preferences";

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & {
  values: Map<string, string>;
} {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe("preferences", () => {
  it("uses built-in bed sizes until a printer is chosen", () => {
    const prefs = defaultPreferences();
    expect(buildPlateFromPreferences(prefs, 220)).toEqual({
      widthMm: 220,
      depthMm: 220,
    });
    expect(buildPlateFromPreferences(prefs, 250)).toEqual({
      widthMm: 250,
      depthMm: 250,
    });
  });

  it("uses the printer bed when a preset or custom size is set", () => {
    const preset = {
      ...defaultPreferences(),
      printerId: "bambu-x1c",
    };
    expect(buildPlateFromPreferences(preset, 220)).toEqual({
      widthMm: 256,
      depthMm: 256,
    });
    expect(
      buildPlateFromPreferences(
        { ...defaultPreferences(), printerId: "prusa-core-one" },
        220,
      ),
    ).toEqual({ widthMm: 250, depthMm: 220 });
    expect(
      buildPlateFromPreferences(
        { ...defaultPreferences(), printerId: "prusa-core-one-l" },
        220,
      ),
    ).toEqual({ widthMm: 300, depthMm: 300 });
    const custom = {
      ...defaultPreferences(),
      printerId: BUILD_PLATE_CUSTOM_ID,
      printerWidthMm: 300,
      printerDepthMm: 280,
    };
    expect(buildPlateFromPreferences(custom, 220)).toEqual({
      widthMm: 300,
      depthMm: 280,
    });
  });

  it("round-trips preferences and migrates a missing version", () => {
    const storage = memoryStore();
    writePreferences(
      { ...defaultPreferences(), filament: "petg", lengthUnit: "in" },
      storage,
    );
    expect(readPreferences(storage)).toMatchObject({
      schemaVersion: PREFERENCES_SCHEMA_VERSION,
      filament: "petg",
      lengthUnit: "in",
    });
    const legacy = memoryStore({
      "gridfinity-studio-preferences": JSON.stringify({ filament: "petg" }),
    });
    expect(readPreferences(legacy).filament).toBe("petg");
    expect(migratePreferences({ filament: "nope" }).filament).toBe("pla");
  });

  it("defaults base and insert colors and keeps valid hex values", () => {
    expect(defaultPreferences()).toMatchObject({
      baseColor: "#a3a3a3",
      insertColor: "#ffffff",
    });
    expect(
      migratePreferences({
        baseColor: "#112233",
        insertColor: "#AABBCC",
      }),
    ).toMatchObject({
      baseColor: "#112233",
      insertColor: "#aabbcc",
    });
    expect(migratePreferences({ baseColor: "red", insertColor: 12 })).toMatchObject({
      baseColor: "#a3a3a3",
      insertColor: "#ffffff",
    });
    const storage = memoryStore();
    writePreferences(
      {
        ...defaultPreferences(),
        baseColor: "#445566",
        insertColor: "#778899",
      },
      storage,
    );
    expect(readPreferences(storage)).toMatchObject({
      baseColor: "#445566",
      insertColor: "#778899",
    });
  });

  it("rejects preferences written by a newer build", () => {
    expect(() =>
      migratePreferences({ schemaVersion: PREFERENCES_SCHEMA_VERSION + 1 }),
    ).toThrow(LibraryVersionError);
  });
});
