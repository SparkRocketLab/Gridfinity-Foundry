import {
  migrateDocument,
  validateDocument,
  type StudioDocument,
} from "@gridfinity-studio/document";
import type { LabelDraft } from "@gridfinity-studio/labels";
import { LibraryVersionError, newerLibraryMessage } from "./libraryVersion";

export const DB_NAME = "gridfinity-studio";
const DB_VERSION = 2;
const DOCS = "documents";
const BLOBS = "blobs";
const META = "meta";

/** Envelope around a saved design. Existing cutout rows are version 1. */
export const LIBRARY_SCHEMA_VERSION = 2;

export type LibraryProduct =
  | "baseplate"
  | "box"
  | "inserts"
  | "meshCutout"
  | "labels";

export type BaseplateEditorState = {
  customGridSize: boolean;
  sizeByDrawer: boolean;
  drawerFitMode: "undersize" | "exact";
  drawerWidth: number;
  drawerDepth: number;
  widthSpacers: boolean;
  depthSpacers: boolean;
  widthBias: number;
  depthBias: number;
};

export type LabelLibraryPayload = {
  draft: LabelDraft;
  batch: LabelDraft[];
};

export type StoredProject = {
  id: string;
  librarySchemaVersion: number;
  product: LibraryProduct;
  title: string;
  updatedAt: string;
  document?: StudioDocument;
  labels?: LabelLibraryPayload;
  editor?: BaseplateEditorState;
};

export type ProjectSummary = Pick<
  StoredProject,
  "id" | "title" | "updatedAt" | "product"
>;

type LibraryMigration = {
  from: number;
  to: number;
  migrate: (row: Record<string, unknown>) => Record<string, unknown>;
};

const libraryMigrations: LibraryMigration[] = [
  {
    from: 1,
    to: 2,
    migrate: (row) => {
      const next: Record<string, unknown> = {
        ...row,
        librarySchemaVersion: 2,
      };
      if (next.document && typeof next.document === "object") {
        next.document = migrateStoredDocument(next.document);
      }
      return next;
    },
  },
];

function migrateStoredDocument(input: unknown): StudioDocument {
  try {
    const migrated = migrateDocument(input);
    const errors = validateDocument(migrated).filter(
      (item) => item.severity === "error",
    );
    if (errors.length > 0) {
      throw new Error(errors[0]!.message);
    }
    return migrated;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not upgrade design";
    if (/newer than supported/i.test(message)) {
      throw new LibraryVersionError(
        "This library was written by a newer Gridfinity Foundry.",
      );
    }
    throw error instanceof Error ? error : new Error(message);
  }
}

function isLibraryProduct(value: unknown): value is LibraryProduct {
  return (
    value === "baseplate" ||
    value === "box" ||
    value === "inserts" ||
    value === "meshCutout" ||
    value === "labels"
  );
}

function isLabelDraft(value: unknown): value is LabelDraft {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const kind = (value as { kind?: unknown }).kind;
  return kind === "fastener" || kind === "item" || kind === "resistor";
}

function normalizeLabels(value: unknown): LabelLibraryPayload {
  if (typeof value !== "object" || value === null) {
    throw new Error("Saved labels are missing");
  }
  const raw = value as { draft?: unknown; batch?: unknown };
  if (!isLabelDraft(raw.draft)) {
    throw new Error("Saved labels are missing a draft");
  }
  const batch = Array.isArray(raw.batch) ? raw.batch.filter(isLabelDraft) : [];
  return { draft: raw.draft, batch };
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function defaultBaseplateEditor(): BaseplateEditorState {
  return {
    customGridSize: false,
    sizeByDrawer: false,
    drawerFitMode: "undersize",
    drawerWidth: 126,
    drawerDepth: 84,
    widthSpacers: false,
    depthSpacers: false,
    widthBias: 0.5,
    depthBias: 0.5,
  };
}

export function normalizeBaseplateEditor(value: unknown): BaseplateEditorState {
  const defaults = defaultBaseplateEditor();
  if (typeof value !== "object" || value === null) {
    return defaults;
  }
  const raw = value as Record<string, unknown>;
  return {
    customGridSize: raw.customGridSize === true,
    sizeByDrawer: raw.sizeByDrawer === true,
    drawerFitMode: raw.drawerFitMode === "exact" ? "exact" : "undersize",
    drawerWidth: numberOr(raw.drawerWidth, defaults.drawerWidth),
    drawerDepth: numberOr(raw.drawerDepth, defaults.drawerDepth),
    widthSpacers: raw.widthSpacers === true,
    depthSpacers: raw.depthSpacers === true,
    widthBias: numberOr(raw.widthBias, defaults.widthBias),
    depthBias: numberOr(raw.depthBias, defaults.depthBias),
  };
}

export function upgradeStoredProject(input: unknown): StoredProject {
  if (typeof input !== "object" || input === null) {
    throw new Error("Saved design is not valid");
  }
  let current = { ...(input as Record<string, unknown>) };
  let version =
    typeof current.librarySchemaVersion === "number"
      ? current.librarySchemaVersion
      : 1;
  if (version > LIBRARY_SCHEMA_VERSION) {
    throw new LibraryVersionError(
      newerLibraryMessage(version, LIBRARY_SCHEMA_VERSION),
    );
  }
  while (version < LIBRARY_SCHEMA_VERSION) {
    const step = libraryMigrations.find((item) => item.from === version);
    if (!step) {
      throw new Error(`No library migration from schema ${version}`);
    }
    current = step.migrate(current);
    version = step.to;
    current.librarySchemaVersion = version;
  }
  if (!isLibraryProduct(current.product)) {
    throw new Error("Saved design has an unknown type");
  }
  const id = typeof current.id === "string" ? current.id : "";
  if (!id) {
    throw new Error("Saved design is missing an id");
  }
  const product = current.product;
  const updatedAt =
    typeof current.updatedAt === "string"
      ? current.updatedAt
      : new Date().toISOString();
  const project: StoredProject = {
    id,
    librarySchemaVersion: LIBRARY_SCHEMA_VERSION,
    product,
    title: typeof current.title === "string" ? current.title : "Untitled",
    updatedAt,
  };
  if (product === "labels") {
    project.labels = normalizeLabels(current.labels);
    return project;
  }
  if (!current.document || typeof current.document !== "object") {
    throw new Error("Saved design is missing its document");
  }
  project.document = migrateStoredDocument(current.document);
  project.title = project.document.meta.title || project.title;
  if (product === "baseplate" && current.editor !== undefined) {
    project.editor = normalizeBaseplateEditor(current.editor);
  }
  return project;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DOCS)) {
        db.createObjectStore(DOCS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(BLOBS)) {
        db.createObjectStore(BLOBS);
      }
      if (!db.objectStoreNames.contains(META)) {
        db.createObjectStore(META);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

function reqAs<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

export async function upgradeLibrary(): Promise<void> {
  const db = await openDb();
  try {
    const reading = db.transaction(DOCS, "readonly");
    const all = await reqAs<unknown[]>(reading.objectStore(DOCS).getAll());
    const upgraded = all.map((row) => upgradeStoredProject(row));
    const writing = db.transaction([DOCS, META], "readwrite");
    const docs = writing.objectStore(DOCS);
    for (const project of upgraded) {
      docs.put(project);
    }
    writing.objectStore(META).put(LIBRARY_SCHEMA_VERSION, "librarySchemaVersion");
    await txDone(writing);
  } finally {
    db.close();
  }
}

export async function saveProject(
  project: StoredProject,
  blobs: Map<string, Blob> = new Map(),
): Promise<void> {
  const stored = upgradeStoredProject({
    ...project,
    librarySchemaVersion: LIBRARY_SCHEMA_VERSION,
  });
  const db = await openDb();
  try {
    const tx = db.transaction([DOCS, BLOBS], "readwrite");
    tx.objectStore(DOCS).put(stored);
    const blobStore = tx.objectStore(BLOBS);
    for (const [key, blob] of blobs) {
      blobStore.put(blob, key);
    }
    await txDone(tx);
  } finally {
    db.close();
  }
}

function readBlobs(
  db: IDBDatabase,
  uris: string[],
): Promise<Map<string, Blob>> {
  if (uris.length === 0) {
    return Promise.resolve(new Map());
  }
  const tx = db.transaction(BLOBS, "readonly");
  const store = tx.objectStore(BLOBS);
  const requests = uris.map((uri) => reqAs<Blob | undefined>(store.get(uri)));
  return Promise.all(requests).then((values) => {
    const blobs = new Map<string, Blob>();
    uris.forEach((uri, index) => {
      const blob = values[index];
      if (blob) {
        blobs.set(uri, blob);
      }
    });
    return blobs;
  });
}

export async function loadProject(
  id: string,
): Promise<{ project: StoredProject; blobs: Map<string, Blob> } | null> {
  const db = await openDb();
  try {
    const tx = db.transaction(DOCS, "readonly");
    const raw = await reqAs<unknown>(tx.objectStore(DOCS).get(id));
    if (!raw) {
      return null;
    }
    const project = upgradeStoredProject(raw);
    const uris = project.document?.assets.map((asset) => asset.uri) ?? [];
    const blobs = await readBlobs(db, uris);
    return { project, blobs };
  } finally {
    db.close();
  }
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const db = await openDb();
  try {
    const tx = db.transaction(DOCS, "readonly");
    const all = await reqAs<unknown[]>(tx.objectStore(DOCS).getAll());
    return all
      .map((row) => upgradeStoredProject(row))
      .map((project) => ({
        id: project.id,
        title: project.title,
        updatedAt: project.updatedAt,
        product: project.product,
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } finally {
    db.close();
  }
}

export async function readLibrary(): Promise<{
  projects: StoredProject[];
  blobs: Map<string, Blob>;
}> {
  const db = await openDb();
  try {
    const tx = db.transaction(DOCS, "readonly");
    const all = await reqAs<unknown[]>(tx.objectStore(DOCS).getAll());
    const projects = all.map((row) => upgradeStoredProject(row));
    const uris = new Set<string>();
    for (const project of projects) {
      for (const asset of project.document?.assets ?? []) {
        uris.add(asset.uri);
      }
    }
    const blobs = await readBlobs(db, [...uris]);
    return { projects, blobs };
  } finally {
    db.close();
  }
}

export async function deleteProject(id: string): Promise<void> {
  const loaded = await loadProject(id);
  const db = await openDb();
  try {
    const tx = db.transaction([DOCS, BLOBS], "readwrite");
    tx.objectStore(DOCS).delete(id);
    if (loaded) {
      const blobStore = tx.objectStore(BLOBS);
      for (const uri of loaded.blobs.keys()) {
        blobStore.delete(uri);
      }
    }
    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function renameProject(
  id: string,
  title: string,
): Promise<StoredProject | null> {
  const loaded = await loadProject(id);
  if (!loaded) {
    return null;
  }
  const updatedAt = new Date().toISOString();
  const next: StoredProject = {
    ...loaded.project,
    title,
    updatedAt,
  };
  if (next.document) {
    next.document = {
      ...next.document,
      meta: { ...next.document.meta, title, updatedAt },
    };
  }
  await saveProject(next, loaded.blobs);
  return next;
}

export function downloadDocumentJson(doc: StudioDocument, filename: string): void {
  const blob = new Blob([JSON.stringify(doc, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function readDocumentJson(file: File): Promise<StudioDocument> {
  const text = await file.text();
  const parsed: unknown = JSON.parse(text);
  return migrateStoredDocument(parsed);
}
