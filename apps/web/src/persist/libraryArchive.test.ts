import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { createEmptyDocument } from "@gridfinity-studio/document";
import { exportLibraryZip, importLibraryZip } from "./libraryArchive";
import { LibraryVersionError } from "./libraryVersion";
import {
  PREFERENCES_STORAGE_KEY,
  defaultPreferences,
  readPreferences,
  type KeyValueStore,
} from "./preferences";
import {
  DB_NAME,
  LIBRARY_SCHEMA_VERSION,
  listProjects,
  loadProject,
  saveProject,
  type StoredProject,
} from "./projectStore";

async function resetDb(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

function memoryStorage(): KeyValueStore {
  const values = new Map<string, string>();
  const storage: KeyValueStore = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: storage,
  });
  return storage;
}

function project(id: string, title: string): StoredProject {
  const document = createEmptyDocument({ id, title });
  return {
    id,
    librarySchemaVersion: LIBRARY_SCHEMA_VERSION,
    product: "baseplate",
    title,
    updatedAt: document.meta.updatedAt,
    document,
  };
}

describe("library archive", () => {
  beforeEach(async () => {
    await resetDb();
    memoryStorage();
  });

  it("round-trips designs and blobs in one zip and merges by id", async () => {
    const withPhoto = project("shared", "Original");
    withPhoto.product = "inserts";
    withPhoto.document!.assets = [
      { id: "photo", kind: "photo", uri: "photo://shared", mimeType: "image/png" },
    ];
    await saveProject(
      withPhoto,
      new Map([["photo://shared", new Blob(["image-bytes"], { type: "image/png" })]]),
    );
    await saveProject(project("local-only", "Stay"));
    const zip = await exportLibraryZip({
      ...defaultPreferences(),
      filament: "petg",
      lengthUnit: "in",
    });

    await resetDb();
    await saveProject(project("local-only", "Stay"));
    await saveProject(project("shared", "Older local"));
    const count = await importLibraryZip(zip);
    expect(count).toBe(2);
    const titles = (await listProjects()).map((item) => item.title).sort();
    expect(titles).toEqual(["Original", "Stay"]);
    const loaded = await loadProject("shared");
    expect(await loaded?.blobs.get("photo://shared")?.text()).toBe("image-bytes");
    expect(readPreferences().filament).toBe("petg");
    expect(readPreferences().lengthUnit).toBe("in");
  });

  it("rejects an archive from a newer build without writing", async () => {
    await saveProject(project("kept", "Kept"));
    const { zipSync, strToU8 } = await import("fflate");
    const zip = zipSync({
      "manifest.json": strToU8(
        JSON.stringify({
          librarySchemaVersion: LIBRARY_SCHEMA_VERSION + 4,
          preferences: defaultPreferences(),
          projects: [],
          blobs: [],
        }),
      ),
    });
    await expect(importLibraryZip(zip)).rejects.toBeInstanceOf(LibraryVersionError);
    expect((await listProjects()).map((item) => item.id)).toEqual(["kept"]);
    expect(localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull();
  });
});
