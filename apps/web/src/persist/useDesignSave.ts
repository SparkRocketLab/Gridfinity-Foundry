import { useCallback, useRef } from "react";
import { librarySaveTarget, type SavedIdentity } from "./librarySave";
import { saveProject, type StoredProject } from "./projectStore";

export function useDesignSave({
  initial,
  buildProject,
  getBlobs,
  onError,
}: {
  initial: SavedIdentity | null;
  buildProject: (id: string, title: string) => StoredProject;
  getBlobs?: () => Map<string, Blob>;
  onError?: (message: string) => void;
}): (title: string) => Promise<StoredProject | null> {
  const saved = useRef(initial);
  const buildRef = useRef(buildProject);
  buildRef.current = buildProject;
  const blobsRef = useRef(getBlobs);
  blobsRef.current = getBlobs;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  return useCallback(async (title: string) => {
    const target = librarySaveTarget(
      saved.current,
      title,
      crypto.randomUUID(),
    );
    if (!target) {
      return null;
    }
    const project: StoredProject = {
      ...buildRef.current(target.id, target.title),
      id: target.id,
      title: target.title,
      updatedAt: new Date().toISOString(),
    };
    try {
      await saveProject(project, blobsRef.current?.() ?? new Map());
      saved.current = { id: target.id, title: target.title };
      return project;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save";
      onErrorRef.current?.(message);
      throw error;
    }
  }, []);
}
