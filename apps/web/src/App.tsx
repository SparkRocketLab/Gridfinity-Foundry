import { Component, Suspense, lazy, useCallback, useMemo, useState, type ReactNode } from "react";
import { BaseplateWorkspace } from "./products/baseplate/BaseplateWorkspace";
import { BinWorkspace } from "./products/bin/BinWorkspace";
import { LabelsWorkspace } from "./products/labels/LabelsWorkspace";
import { HomeScreen } from "./studio/HomeScreen";
import { StudioTopbar } from "./studio/Topbar";
import type {
  ProductWorkspaceProps,
  StudioProduct,
  StudioScreen,
  WorkspaceChrome,
} from "./studio/types";
import type { LengthUnit } from "./units";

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

export function App() {
  const [screen, setScreen] = useState<StudioScreen>("home");
  const [visited, setVisited] = useState<Partial<Record<StudioProduct, boolean>>>(
    {},
  );
  const [lengthUnit, setLengthUnit] = useState<LengthUnit>("mm");
  const [chromeByProduct, setChromeByProduct] = useState(
    EMPTY_CHROME_BY_PRODUCT,
  );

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

  const choose = (product: StudioProduct) => {
    setScreen(product);
    setVisited((current) =>
      current[product] ? current : { ...current, [product]: true },
    );
  };

  const chrome =
    screen === "home"
      ? EMPTY_CHROME
      : (chromeByProduct[screen] ?? EMPTY_CHROME);

  return (
    <div className={`app${screen === "home" ? " is-home" : ""}`}>
      <StudioTopbar
        screen={screen}
        onGoHome={() => setScreen("home")}
        lengthUnit={lengthUnit}
        onLengthUnitChange={setLengthUnit}
        canUndo={chrome.canUndo}
        canRedo={chrome.canRedo}
        onUndo={chrome.onUndo}
        onRedo={chrome.onRedo}
        canExport={chrome.canExport}
        showExport={
          screen === "inserts" || screen === "meshCutout"
            ? chrome.showExport === true
            : true
        }
        showHistory={
          screen === "inserts" || screen === "meshCutout"
            ? chrome.showHistory !== false
            : true
        }
        showUnits={chrome.showUnits !== false}
        exportFormats={chrome.exportFormats}
        onExport={chrome.onExport}
        insertWorkflow={chrome.insertWorkflow}
        meshWorkflow={chrome.meshWorkflow}
      />
      {screen === "home" ? <HomeScreen onChoose={choose} /> : null}
      {visited.baseplate ? (
        <div
          className={screen === "baseplate" ? "workspace-host" : "workspace-host is-hidden"}
          hidden={screen !== "baseplate"}
        >
          <BaseplateWorkspace
            lengthUnit={lengthUnit}
            onChromeChange={onChrome.baseplate}
            active={screen === "baseplate"}
          />
        </div>
      ) : null}
      {visited.inserts ? (
        <div
          className={screen === "inserts" ? "workspace-host" : "workspace-host is-hidden"}
          hidden={screen !== "inserts"}
        >
          <CutoutHost
            lengthUnit={lengthUnit}
            onChromeChange={onChrome.inserts}
            active={screen === "inserts"}
          />
        </div>
      ) : null}
      {visited.meshCutout ? (
        <div
          className={
            screen === "meshCutout" ? "workspace-host" : "workspace-host is-hidden"
          }
          hidden={screen !== "meshCutout"}
        >
          <MeshCutoutHost
            lengthUnit={lengthUnit}
            onChromeChange={onChrome.meshCutout}
            active={screen === "meshCutout"}
          />
        </div>
      ) : null}
      {visited.box ? (
        <div
          className={screen === "box" ? "workspace-host" : "workspace-host is-hidden"}
          hidden={screen !== "box"}
        >
          <BinWorkspace
            lengthUnit={lengthUnit}
            onChromeChange={onChrome.box}
            active={screen === "box"}
          />
        </div>
      ) : null}
      {visited.labels ? (
        <div
          className={screen === "labels" ? "workspace-host" : "workspace-host is-hidden"}
          hidden={screen !== "labels"}
        >
          <LabelsWorkspace
            lengthUnit={lengthUnit}
            onChromeChange={onChrome.labels}
            active={screen === "labels"}
          />
        </div>
      ) : null}
    </div>
  );
}
