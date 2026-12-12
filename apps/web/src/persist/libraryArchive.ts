import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { LibraryVersionError, newerLibraryMessage } from "./libraryVersion";
import {
  migratePreferences,
  writePreferences,
  type StudioPreferences,
} from "./preferences";
import {
  LIBRARY_SCHEMA_VERSION,
  readLibrary,
  saveProject,
  upgradeStoredProject,
} from "./projectStore";

const MANIFEST = "manifest.json";

type ArchiveBlob = {
  uri: string;
  path: string;
  mimeType?: string;
};

type LibraryArchiveManifest = {
  librarySchemaVersion: number;
  preferences: unknown;
  projects: unknown[];
  blobs: ArchiveBlob[];
};

function blobPath(index: number): string {
  return `blobs/${index}`;
}

export async function exportLibraryZip(
  preferences: StudioPreferences,
): Promise<Uint8Array> {
  const { projects, blobs } = await readLibrary();
  const archiveBlobs: ArchiveBlob[] = [];
  const files: Record<string, Uint8Array> = {};
  let index = 0;
  for (const [uri, blob] of blobs) {
    const path = blobPath(index);
    index += 1;
    archiveBlobs.push({
      uri,
      path,
      mimeType: blob.type || undefined,
    });
    files[path] = new Uint8Array(await blob.arrayBuffer());
  }
  const manifest: LibraryArchiveManifest = {
    librarySchemaVersion: LIBRARY_SCHEMA_VERSION,
    preferences,
    projects,
    blobs: archiveBlobs,
  };
  files[MANIFEST] = strToU8(JSON.stringify(manifest));
  return zipSync(files);
}

export async function importLibraryZip(bytes: Uint8Array): Promise<number> {
  const files = unzipSync(bytes);
  const manifestBytes = files[MANIFEST];
  if (!manifestBytes) {
    throw new Error("This file is not a Gridfinity Foundry library");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(strFromU8(manifestBytes)) as unknown;
  } catch {
    throw new Error("This file is not a Gridfinity Foundry library");
  }
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("This file is not a Gridfinity Foundry library");
  }
  const manifest = parsed as Partial<LibraryArchiveManifest>;
  const version =
    typeof manifest.librarySchemaVersion === "number"
      ? manifest.librarySchemaVersion
      : 1;
  if (version > LIBRARY_SCHEMA_VERSION) {
    throw new LibraryVersionError(
      newerLibraryMessage(version, LIBRARY_SCHEMA_VERSION),
    );
  }
  const preferences = migratePreferences(manifest.preferences ?? null);
  const projects = (manifest.projects ?? []).map((row) =>
    upgradeStoredProject(row),
  );
  const blobsByUri = new Map<string, Map<string, Blob>>();
  for (const entry of manifest.blobs ?? []) {
    if (!entry || typeof entry.uri !== "string" || typeof entry.path !== "string") {
      continue;
    }
    const bytesForBlob = files[entry.path];
    if (!bytesForBlob) {
      continue;
    }
    const projectId = projects.find((project) =>
      project.document?.assets.some((asset) => asset.uri === entry.uri),
    )?.id;
    if (!projectId) {
      continue;
    }
    const copy = new Uint8Array(bytesForBlob.byteLength);
    copy.set(bytesForBlob);
    const blob = new Blob([copy], {
      type: entry.mimeType || "application/octet-stream",
    });
    const bucket = blobsByUri.get(projectId) ?? new Map<string, Blob>();
    bucket.set(entry.uri, blob);
    blobsByUri.set(projectId, bucket);
  }
  for (const project of projects) {
    await saveProject(project, blobsByUri.get(project.id) ?? new Map());
  }
  writePreferences(preferences);
  return projects.length;
}
