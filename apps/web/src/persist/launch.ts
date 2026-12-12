import type { StoredProject } from "./projectStore";

export type SavedLaunch = {
  project: StoredProject;
  blobs: Map<string, Blob>;
};
