import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DocumentSession,
  type Command,
} from "@gridfinity-studio/app-core";
import type { StudioDocument } from "@gridfinity-studio/document";
import { useDesignSave } from "../persist/useDesignSave";
import type { SavedLaunch } from "../persist/launch";
import type {
  BaseplateEditorState,
  LibraryProduct,
} from "../persist/projectStore";
import type { InsertWorkflowChrome } from "../products/inserts/InsertWorkflowTabs";
import type { MeshCutoutWorkflowChrome } from "../products/meshCutout/MeshCutoutWorkflowTabs";
import {
  GEOMETRY_EXPORT_FORMATS,
  documentLibraryProject,
  isGeometryExportFormat,
} from "./documentWorkspace";
import type { GeometryExportFormat } from "./ExportDialog";
import type { WorkspaceChrome } from "./types";

export function useDocumentWorkspace({
  saved,
  product,
  createSession,
  onSaveError,
  getBlobs,
  editor,
  replaceHistoryDoc,
  onAfterHistory,
}: {
  saved?: SavedLaunch | null;
  product: Exclude<LibraryProduct, "labels">;
  createSession: () => DocumentSession;
  onSaveError?: (message: string) => void;
  getBlobs?: () => Map<string, Blob>;
  editor?: BaseplateEditorState;
  replaceHistoryDoc?: (document: StudioDocument) => void;
  onAfterHistory?: (document: StudioDocument) => void;
}) {
  const session = useMemo(
    () => createSession(),
    // Workspaces remount when a different design is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [doc, setDoc] = useState(session.Document);
  const replaceHistoryDocRef = useRef(replaceHistoryDoc);
  replaceHistoryDocRef.current = replaceHistoryDoc;
  const onAfterHistoryRef = useRef(onAfterHistory);
  onAfterHistoryRef.current = onAfterHistory;

  const dispatch = useCallback(
    (command: Command, options?: { coalesce?: boolean }): StudioDocument => {
      const next = session.dispatch(command, options);
      setDoc(next);
      return next;
    },
    [session],
  );

  const applyHistory = useCallback((next: StudioDocument) => {
    if (replaceHistoryDocRef.current) {
      replaceHistoryDocRef.current(next);
    } else {
      setDoc(next);
    }
    onAfterHistoryRef.current?.(next);
  }, []);

  const undo = useCallback(() => applyHistory(session.undo()), [
    applyHistory,
    session,
  ]);
  const redo = useCallback(() => applyHistory(session.redo()), [
    applyHistory,
    session,
  ]);

  const saveDesign = useDesignSave({
    initial: saved
      ? { id: saved.project.id, title: saved.project.title }
      : null,
    buildProject: (id, title) =>
      documentLibraryProject({
        id,
        title,
        product,
        document: doc,
        editor,
      }),
    getBlobs,
    onError: onSaveError,
  });

  const saveAndRename = useCallback(
    async (title: string) => {
      const stored = await saveDesign(title);
      if (stored && stored.title !== session.Document.meta.title) {
        setDoc(session.rename(stored.title));
      }
    },
    [saveDesign, session],
  );

  return {
    session,
    doc,
    setDoc,
    dispatch,
    undo,
    redo,
    saveAndRename,
  };
}

export function useWorkspaceChrome({
  active,
  onChromeChange,
  session,
  doc,
  saveAndRename,
  undo,
  redo,
  canExport,
  onExport,
  showExport,
  showHistory,
  insertWorkflow,
  meshWorkflow,
}: {
  active: boolean;
  onChromeChange: (chrome: WorkspaceChrome) => void;
  session: DocumentSession;
  doc: StudioDocument;
  saveAndRename: (title: string) => Promise<void>;
  undo: () => void;
  redo: () => void;
  canExport: boolean;
  onExport: (format: GeometryExportFormat) => void;
  showExport?: boolean;
  showHistory?: boolean;
  insertWorkflow?: InsertWorkflowChrome;
  meshWorkflow?: MeshCutoutWorkflowChrome;
}) {
  const onExportRef = useRef(onExport);
  onExportRef.current = onExport;

  useEffect(() => {
    if (!active) {
      return;
    }
    onChromeChange({
      canUndo: session.CanUndo,
      canRedo: session.CanRedo,
      canExport,
      exportFormats: GEOMETRY_EXPORT_FORMATS,
      showExport,
      showHistory,
      projectTitle: doc.meta.title,
      onSaveDesign: saveAndRename,
      onUndo: undo,
      onRedo: redo,
      onExport: (format) => {
        if (!isGeometryExportFormat(format)) {
          return;
        }
        onExportRef.current(format);
      },
      insertWorkflow,
      meshWorkflow,
    });
  }, [
    active,
    canExport,
    doc.meta.title,
    insertWorkflow,
    meshWorkflow,
    onChromeChange,
    redo,
    saveAndRename,
    session.CanRedo,
    session.CanUndo,
    showExport,
    showHistory,
    undo,
  ]);
}
