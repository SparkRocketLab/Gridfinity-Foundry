import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  DEFAULT_BUILD_PLATE_MM,
  DEFAULT_INSERT_BUILD_PLATE_MM,
} from "@gridfinity-studio/gridfinity";
import { BaseplateWorkspace } from "./products/baseplate/BaseplateWorkspace";
import { BinWorkspace } from "./products/bin/BinWorkspace";
import { LabelsWorkspace } from "./products/labels/LabelsWorkspace";
import { flushLibraryNow } from "./persist/flushLibrary";
import type { SavedLaunch } from "./persist/launch";
import { exportLibraryZip, importLibraryZip } from "./persist/libraryArchive";
import { LibraryVersionError } from "./persist/libraryVersion";
import {
  buildPlateFromPreferences,
  defaultPreferences,
  readPreferences,
  writePreferences,
  type StudioPreferences,
} from "./persist/preferences";
import { loadProject, upgradeLibrary } from "./persist/projectStore";
import { AboutScreen } from "./studio/AboutScreen";
import { noteStudioScreen, presentErrorReport } from "./studio/errorReport";
import { DOCS_URL } from "./studio/links";
import { HomeScreen } from "./studio/HomeScreen";
import { openExternal } from "./studio/openExternal";
import { PreferencesDialog } from "./studio/PreferencesDialog";
import { StudioTopbar } from "./studio/Topbar";
import { triggerBrowserDownload } from "./studio/ExportDialog";
import type {
  ProductWorkspaceProps,
  StudioProduct,
  StudioScreen,
  WorkspaceChrome,
} from "./studio/types";

function loadInsertWorkspace() {
  return import("./products/inserts/InsertWorkspace").then((mod) => ({
    default: mod.InsertWorkspace,
  }));
}

function loadMeshCutoutWorkspace() {
  return import("./products/meshCutout/MeshCutoutWorkspace").then((mod) => ({
    default: mod.MeshCutoutWorkspace,
  }));
}

class LoadErrorBoundary extends Component<
  { children: ReactNode; onRetry: () => void },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    presentErrorReport({ source: "react", error });
  }

  render() {
    if (this.state.error) {
      return (
        <div className="upload-gate">
          <p className="error">{this.state.error.message}</p>
          <button type="button" onClick={this.props.onRetry}>
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function CutoutHost(props: ProductWorkspaceProps) {
  const [generation, setGeneration] = useState(0);
  const Workspace = useMemo(() => lazy(loadInsertWorkspace), [generation]);
  return (
    <LoadErrorBoundary
      key={generation}
      onRetry={() => setGeneration((n) => n + 1)}
    >
      <Suspense
        fallback={
          <div className="upload-gate">
            <p className="upload-gate-status">Loading Cutout…</p>
          </div>
        }
      >
        <Workspace {...props} />
      </Suspense>
    </LoadErrorBoundary>
  );
}

function MeshCutoutHost(props: ProductWorkspaceProps) {
  const [generation, setGeneration] = useState(0);
  const Workspace = useMemo(() => lazy(loadMeshCutoutWorkspace), [generation]);
  return (
    <LoadErrorBoundary
      key={generation}
      onRetry={() => setGeneration((n) => n + 1)}
    >
      <Suspense
        fallback={
          <div className="upload-gate">
            <p className="upload-gate-status">Loading 3D Cutout…</p>
          </div>
        }
      >
        <Workspace {...props} />
      </Suspense>
    </LoadErrorBoundary>
  );
}

const EMPTY_CHROME: WorkspaceChrome = {
  canUndo: false,
  canExport: false,
  onUndo: () => undefined,
  onExport: () => undefined,
};

const EMPTY_INSERT_CHROME: WorkspaceChrome = {
  ...EMPTY_CHROME,
  showExport: false,
  showHistory: false,
};

const EMPTY_LABEL_CHROME: WorkspaceChrome = {
  ...EMPTY_CHROME,
  showUnits: false,
  exportFormats: ["png"],
};

const EMPTY_CHROME_BY_PRODUCT: Record<StudioProduct, WorkspaceChrome> = {
  baseplate: EMPTY_CHROME,
  inserts: EMPTY_INSERT_CHROME,
  box: EMPTY_CHROME,
  labels: EMPTY_LABEL_CHROME,
  collection: EMPTY_CHROME,
  meshCutout: EMPTY_INSERT_CHROME,
};

type LaunchSlot = {
  generation: number;
  saved: SavedLaunch | null;
};

function emptyLaunch(): LaunchSlot {
  return { generation: 0, saved: null };
}

export function App() {
  const [screen, setScreen] = useState<StudioScreen>("home");
  const [launches, setLaunches] = useState<Record<StudioProduct, LaunchSlot>>({
    baseplate: emptyLaunch(),
    inserts: emptyLaunch(),
    box: emptyLaunch(),
    labels: emptyLaunch(),
    collection: emptyLaunch(),
    meshCutout: emptyLaunch(),
  });
  const initialPreferences = (() => {
    try {
      return { preferences: readPreferences(), locked: false, error: null as string | null };
    } catch (error) {
      const message =
        error instanceof LibraryVersionError ? error.message : null;
      return { preferences: defaultPreferences(), locked: message !== null, error: message };
    }
  })();
  const [preferences, setPreferences] = useState<StudioPreferences>(
    initialPreferences.preferences,
  );
  const [preferencesLocked] = useState(initialPreferences.locked);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [agentSetupReport, setAgentSetupReport] = useState<string | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(
    initialPreferences.error,
  );
  const [libraryTick, setLibraryTick] = useState(0);
  const [chromeByProduct, setChromeByProduct] = useState(
    EMPTY_CHROME_BY_PRODUCT,
  );
  const importRef = useRef<HTMLInputElement>(null);

  const setProductChrome = useCallback(
    (product: StudioProduct, chrome: WorkspaceChrome) => {
      setChromeByProduct((current) =>
        current[product] === chrome
          ? current
          : { ...current, [product]: chrome },
      );
    },
    [],
  );

  const onChrome = useMemo(
    () => ({
      baseplate: (chrome: WorkspaceChrome) =>
        setProductChrome("baseplate", chrome),
      inserts: (chrome: WorkspaceChrome) => setProductChrome("inserts", chrome),
      box: (chrome: WorkspaceChrome) => setProductChrome("box", chrome),
      labels: (chrome: WorkspaceChrome) => setProductChrome("labels", chrome),
      meshCutout: (chrome: WorkspaceChrome) =>
        setProductChrome("meshCutout", chrome),
    }),
    [setProductChrome],
  );

  const reportSaveError = useCallback((message: string) => {
    setLibraryError(message);
  }, []);

  const openLaunch = useCallback((product: StudioProduct, saved: SavedLaunch | null) => {
    setLaunches((current) => ({
      ...current,
      [product]: {
        generation: current[product].generation + 1,
        saved,
      },
    }));
    setScreen(product);
  }, []);

  useEffect(() => {
    noteStudioScreen(screen);
  }, [screen]);

  const choose = (product: StudioProduct) => {
    openLaunch(product, null);
  };

  const openSaved = (id: string) => {
    void loadProject(id)
      .then((loaded) => {
        if (!loaded) {
          setLibraryError("That design is no longer saved.");
          setLibraryTick((tick) => tick + 1);
          return;
        }
        openLaunch(loaded.project.product, loaded);
      })
      .catch((error: unknown) => {
        setLibraryError(
          error instanceof Error ? error.message : "Could not open that design",
        );
      });
  };

  const updatePreferences = (next: StudioPreferences) => {
    if (preferencesLocked) {
      return;
    }
    setPreferences(next);
    try {
      writePreferences(next);
    } catch (error) {
      setLibraryError(
        error instanceof Error ? error.message : "Could not save preferences",
      );
    }
  };

  const exportLibrary = useCallback(async () => {
    try {
      await flushLibraryNow();
      const bytes = await exportLibraryZip(readPreferences());
      triggerBrowserDownload({
        bytes,
        mimeType: "application/zip",
        filename: "gridfinity-studio-library.zip",
      });
      setLibraryError(null);
    } catch (error) {
      setLibraryError(
        error instanceof Error ? error.message : "Could not export the library",
      );
    }
  }, []);

  const beginImport = useCallback(() => {
    importRef.current?.click();
  }, []);

  useEffect(() => {
    void upgradeLibrary().catch((error: unknown) => {
      setLibraryError(
        error instanceof Error ? error.message : "Could not upgrade the library",
      );
    });
  }, []);

  useEffect(() => {
    const onLeave = () => {
      void flushLibraryNow();
    };
    window.addEventListener("pagehide", onLeave);
    return () => window.removeEventListener("pagehide", onLeave);
  }, []);

  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) {
      return;
    }
    let cancelled = false;
    let unlistenMenu: (() => void) | undefined;
    let unlistenFlush: (() => void) | undefined;
    let unlistenSetup: (() => void) | undefined;
    void (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      const { invoke } = await import("@tauri-apps/api/core");
      if (cancelled) {
        return;
      }
      unlistenMenu = await listen<string>("menu-action", (event) => {
        if (event.payload === "import-library") {
          beginImport();
        } else if (event.payload === "export-library") {
          void exportLibrary();
        } else if (event.payload === "preferences") {
          setPreferencesOpen(true);
        } else if (event.payload === "about") {
          setScreen("about");
        } else if (event.payload === "help") {
          void openExternal(DOCS_URL);
        }
      });
      unlistenFlush = await listen("flush-library", () => {
        void flushLibraryNow().finally(() => {
          void invoke("finish_close");
        });
      });
      unlistenSetup = await listen<string>("mcp-setup-result", (event) => {
        setAgentSetupReport(event.payload);
      });
    })();
    return () => {
      cancelled = true;
      unlistenMenu?.();
      unlistenFlush?.();
      unlistenSetup?.();
    };
  }, [beginImport, exportLibrary]);

  const chrome =
    screen === "home" || screen === "about"
      ? EMPTY_CHROME
      : (chromeByProduct[screen] ?? EMPTY_CHROME);

  const baseplatePlate = buildPlateFromPreferences(
    preferences,
    DEFAULT_BUILD_PLATE_MM,
  );
  const insertPlate = buildPlateFromPreferences(
    preferences,
    DEFAULT_INSERT_BUILD_PLATE_MM,
  );

  return (
    <div
      className={`app${screen === "home" ? " is-home" : ""}${screen === "about" ? " is-about" : ""}`}
    >
      <StudioTopbar
        screen={screen}
        onGoHome={() => setScreen("home")}
        lengthUnit={preferences.lengthUnit}
        onLengthUnitChange={(lengthUnit) =>
          updatePreferences({ ...preferences, lengthUnit })
        }
        canUndo={chrome.canUndo}
        canRedo={chrome.canRedo}
        onUndo={chrome.onUndo}
        onRedo={chrome.onRedo}
        canExport={chrome.canExport}
        showExport={
          screen === "about"
            ? false
            : screen === "inserts" || screen === "meshCutout"
              ? chrome.showExport === true
              : true
        }
        showHistory={
          screen === "about"
            ? false
            : screen === "inserts" || screen === "meshCutout"
              ? chrome.showHistory !== false
              : true
        }
        showUnits={screen !== "about" && chrome.showUnits !== false}
        exportFormats={chrome.exportFormats}
        onExport={chrome.onExport}
        insertWorkflow={chrome.insertWorkflow}
        meshWorkflow={chrome.meshWorkflow}
        projectTitle={chrome.projectTitle}
        onSaveDesign={chrome.onSaveDesign}
        onImportLibrary={beginImport}
        onExportLibrary={() => {
          void exportLibrary();
        }}
        onOpenPreferences={() => setPreferencesOpen(true)}
        onOpenAbout={() => setScreen("about")}
      />
      <input
        ref={importRef}
        type="file"
        accept=".zip,application/zip"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) {
            return;
          }
          void file.arrayBuffer().then(async (buffer) => {
            try {
              await importLibraryZip(new Uint8Array(buffer));
              setPreferences(readPreferences());
              setLibraryError(null);
              setLibraryTick((tick) => tick + 1);
            } catch (error) {
              setLibraryError(
                error instanceof Error ? error.message : "Could not import the library",
              );
            }
          });
        }}
      />
      <PreferencesDialog
        open={preferencesOpen}
        preferences={preferences}
        onChange={updatePreferences}
        onClose={() => setPreferencesOpen(false)}
      />
      {agentSetupReport !== null ? (
        <div
          className="library-dialog-backdrop"
          role="presentation"
          onClick={() => setAgentSetupReport(null)}
        >
          <div
            className="library-dialog agent-setup-dialog"
            role="dialog"
            aria-labelledby="agent-setup-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="agent-setup-title">AI assistants</h2>
            <p className="agent-setup-report">{agentSetupReport}</p>
            <div className="library-dialog-actions">
              <button type="button" className="primary" onClick={() => setAgentSetupReport(null)}>
                Done
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {screen === "about" ? <AboutScreen /> : null}
      {screen === "home" ? (
        <HomeScreen
          onChoose={choose}
          onOpen={openSaved}
          refreshKey={libraryTick}
          libraryError={libraryError}
        />
      ) : null}
      {launches.baseplate.generation > 0 ? (
        <div
          key={`baseplate-${launches.baseplate.generation}`}
          className={screen === "baseplate" ? "workspace-host" : "workspace-host is-hidden"}
          hidden={screen !== "baseplate"}
        >
          <BaseplateWorkspace
            lengthUnit={preferences.lengthUnit}
            onChromeChange={onChrome.baseplate}
            active={screen === "baseplate"}
            saved={launches.baseplate.saved}
            buildPlateMm={baseplatePlate}
            onSaveError={reportSaveError}
          />
        </div>
      ) : null}
      {launches.inserts.generation > 0 ? (
        <div
          key={`inserts-${launches.inserts.generation}`}
          className={screen === "inserts" ? "workspace-host" : "workspace-host is-hidden"}
          hidden={screen !== "inserts"}
        >
          <CutoutHost
            lengthUnit={preferences.lengthUnit}
            onChromeChange={onChrome.inserts}
            active={screen === "inserts"}
            saved={launches.inserts.saved}
            buildPlateMm={insertPlate}
            onSaveError={reportSaveError}
          />
        </div>
      ) : null}
      {launches.meshCutout.generation > 0 ? (
        <div
          key={`mesh-${launches.meshCutout.generation}`}
          className={
            screen === "meshCutout" ? "workspace-host" : "workspace-host is-hidden"
          }
          hidden={screen !== "meshCutout"}
        >
          <MeshCutoutHost
            lengthUnit={preferences.lengthUnit}
            onChromeChange={onChrome.meshCutout}
            active={screen === "meshCutout"}
            saved={launches.meshCutout.saved}
            buildPlateMm={insertPlate}
            onSaveError={reportSaveError}
          />
        </div>
      ) : null}
      {launches.box.generation > 0 ? (
        <div
          key={`box-${launches.box.generation}`}
          className={screen === "box" ? "workspace-host" : "workspace-host is-hidden"}
          hidden={screen !== "box"}
        >
          <BinWorkspace
            lengthUnit={preferences.lengthUnit}
            onChromeChange={onChrome.box}
            active={screen === "box"}
            saved={launches.box.saved}
            buildPlateMm={insertPlate}
            onSaveError={reportSaveError}
          />
        </div>
      ) : null}
      {launches.labels.generation > 0 ? (
        <div
          key={`labels-${launches.labels.generation}`}
          className={screen === "labels" ? "workspace-host" : "workspace-host is-hidden"}
          hidden={screen !== "labels"}
        >
          <LabelsWorkspace
            lengthUnit={preferences.lengthUnit}
            onChromeChange={onChrome.labels}
            active={screen === "labels"}
            saved={launches.labels.saved}
            onSaveError={reportSaveError}
          />
        </div>
      ) : null}
    </div>
  );
}
