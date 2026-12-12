import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  DOCUMENT_SCHEMA_VERSION,
  createEmptyDocument,
} from "@gridfinity-studio/document";
import { LibraryVersionError } from "./libraryVersion";
import {
  DB_NAME,
  LIBRARY_SCHEMA_VERSION,
  deleteProject,
  listProjects,
  loadProject,
  renameProject,
  saveProject,
  upgradeLibrary,
  upgradeStoredProject,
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

async function seedVersion1(row: unknown): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("documents")) {
        db.createObjectStore("documents", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("blobs")) {
        db.createObjectStore("blobs");
      }
    };
    req.onerror = () => reject(req.error ?? new Error("open failed"));
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction("documents", "readwrite");
      tx.objectStore("documents").put(row);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error ?? new Error("seed failed"));
    };
  });
}

function cutout(id: string, title = "Cutout"): StoredProject {
  const document = createEmptyDocument({ id, title });
  document.assets.push({
    id: "photo-1",
    kind: "photo",
    uri: `photo://${id}`,
    mimeType: "image/png",
  });
  return {
    id,
    librarySchemaVersion: LIBRARY_SCHEMA_VERSION,
    product: "inserts",
    title,
    updatedAt: document.meta.updatedAt,
    document,
  };
}

describe("project store", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("saves and loads a design with its photo blob", async () => {
    const project = cutout("cut-1");
    const blobs = new Map<string, Blob>([
      ["photo://cut-1", new Blob(["png-bytes"], { type: "image/png" })],
    ]);
    await saveProject(project, blobs);
    const loaded = await loadProject("cut-1");
    expect(loaded?.project.title).toBe("Cutout");
    expect(loaded?.project.librarySchemaVersion).toBe(LIBRARY_SCHEMA_VERSION);
    expect(await loaded?.blobs.get("photo://cut-1")?.text()).toBe("png-bytes");
    const cad = cutout("mesh-1", "3D Cutout");
    cad.product = "meshCutout";
    cad.document!.assets = [
      { id: "cad-1", kind: "stl", uri: "cad://cad-1/part.stl" },
    ];
    await saveProject(
      cad,
      new Map([["cad://cad-1/part.stl", new Blob(["stl"])]]),
    );
    const mesh = await loadProject("mesh-1");
    expect(await mesh?.blobs.get("cad://cad-1/part.stl")?.text()).toBe("stl");
  });

  it("lists, renames, and deletes", async () => {
    await saveProject(cutout("a", "Alpha"));
    await saveProject(cutout("b", "Beta"));
    expect((await listProjects()).map((item) => item.id).sort()).toEqual([
      "a",
      "b",
    ]);
    await renameProject("a", "Renamed");
    expect((await loadProject("a"))?.project.document?.meta.title).toBe("Renamed");
    await deleteProject("b");
    expect(await loadProject("b")).toBeNull();
  });

  it("upgrades a version-1 row and an older document", async () => {
    const document = createEmptyDocument({ id: "old", title: "Old cutout" });
    document.schemaVersion = 11 as typeof DOCUMENT_SCHEMA_VERSION;
    await seedVersion1({
      id: "old",
      product: "inserts",
      title: "Old cutout",
      updatedAt: document.meta.updatedAt,
      document,
    });
    await upgradeLibrary();
    const loaded = await loadProject("old");
    expect(loaded?.project.librarySchemaVersion).toBe(LIBRARY_SCHEMA_VERSION);
    expect(loaded?.project.document?.schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);
  });

  it("leaves a newer library untouched", async () => {
    await seedVersion1({
      id: "future",
      librarySchemaVersion: LIBRARY_SCHEMA_VERSION + 3,
      product: "inserts",
      title: "Future",
      updatedAt: "2026-01-01T00:00:00.000Z",
      document: createEmptyDocument({ id: "future", title: "Future" }),
    });
    await expect(upgradeLibrary()).rejects.toBeInstanceOf(LibraryVersionError);
    expect(() =>
      upgradeStoredProject({
        librarySchemaVersion: LIBRARY_SCHEMA_VERSION + 3,
        id: "future",
        product: "inserts",
        title: "Future",
        document: createEmptyDocument({ id: "future" }),
      }),
    ).toThrow(LibraryVersionError);
    const raw = await new Promise<unknown>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("documents", "readonly");
        const get = tx.objectStore("documents").get("future");
        get.onsuccess = () => {
          resolve(get.result);
          db.close();
        };
        get.onerror = () => reject(get.error);
      };
      req.onerror = () => reject(req.error);
    });
    expect((raw as { librarySchemaVersion: number }).librarySchemaVersion).toBe(
      LIBRARY_SCHEMA_VERSION + 3,
    );
  });
});
