import {
  migrateDocument,
  validateDocument,
  type StudioDocument,
} from "@gridfinity-studio/document";

const DB_NAME = "gridfinity-studio";
const DB_VERSION = 1;
const DOCS = "documents";
const BLOBS = "blobs";

export type StoredProject = {
  id: string;
  product: "baseplate" | "inserts" | "box";
  title: string;
  updatedAt: string;
  document: StudioDocument;
};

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
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

function reqAs<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

export async function saveProject(
  project: StoredProject,
  blobs: Map<string, Blob> = new Map(),
): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([DOCS, BLOBS], "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Save failed"));
    tx.objectStore(DOCS).put(project);
    for (const [key, blob] of blobs) {
      tx.objectStore(BLOBS).put(blob, key);
    }
  });
}

export async function loadProject(
  id: string,
): Promise<{ project: StoredProject; blobs: Map<string, Blob> } | null> {
  const db = await openDb();
  const tx = db.transaction([DOCS, BLOBS], "readonly");
  const raw = await reqAs<StoredProject | undefined>(tx.objectStore(DOCS).get(id));
  if (!raw) {
    return null;
  }
  const blobs = new Map<string, Blob>();
  for (const asset of raw.document.assets) {
    const blob = await reqAs<Blob | undefined>(tx.objectStore(BLOBS).get(asset.uri));
    if (blob) {
      blobs.set(asset.uri, blob);
    }
  }
  const migrated = migrateDocument(raw.document);
  const errors = validateDocument(migrated).filter((d) => d.severity === "error");
  if (errors.length > 0) {
    throw new Error(errors[0]!.message);
  }
  return {
    project: { ...raw, document: migrated },
    blobs,
  };
}

export async function listProjects(
  product?: StoredProject["product"],
): Promise<Array<Pick<StoredProject, "id" | "title" | "updatedAt" | "product">>> {
  const db = await openDb();
  const tx = db.transaction(DOCS, "readonly");
  const all = await reqAs<StoredProject[]>(tx.objectStore(DOCS).getAll());
  return all
    .filter((p) => (product ? p.product === product : true))
    .map((p) => ({
      id: p.id,
      title: p.title,
      updatedAt: p.updatedAt,
      product: p.product,
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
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
  const migrated = migrateDocument(parsed);
  const errors = validateDocument(migrated).filter((d) => d.severity === "error");
  if (errors.length > 0) {
    throw new Error(errors[0]!.message);
  }
  return migrated;
}
