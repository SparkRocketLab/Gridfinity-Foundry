import { Component, Suspense, lazy, useCallback, useMemo, useState, type ReactNode } from "react";
import { BaseplateWorkspace } from "./products/baseplate/BaseplateWorkspace";
import { BinWorkspace } from "./products/bin/BinWorkspace";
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

export function App() {
  const [screen, setScreen] = useState<StudioScreen>("home");
  const [baseplateVisited, setBaseplateVisited] = useState(false);
  const [insertsVisited, setInsertsVisited] = useState(false);
  const [binVisited, setBinVisited] = useState(false);
  const [lengthUnit, setLengthUnit] = useState<LengthUnit>("mm");
  const [baseplateChrome, setBaseplateChrome] = useState<WorkspaceChrome>(EMPTY_CHROME);
  const [insertChrome, setInsertChrome] = useState<WorkspaceChrome>(EMPTY_INSERT_CHROME);
  const [binChrome, setBinChrome] = useState<WorkspaceChrome>(EMPTY_CHROME);

  const onBaseplateChrome = useCallback((chrome: WorkspaceChrome) => {
    setBaseplateChrome(chrome);
  }, []);
  const onInsertChrome = useCallback((chrome: WorkspaceChrome) => {
    setInsertChrome(chrome);
  }, []);
  const onBinChrome = useCallback((chrome: WorkspaceChrome) => {
    setBinChrome(chrome);
  }, []);

  const choose = (product: StudioProduct) => {
    setScreen(product);
    if (product === "baseplate") {
      setBaseplateVisited(true);
    }
    if (product === "inserts") {
      setInsertsVisited(true);
    }
    if (product === "box") {
      setBinVisited(true);
    }
  };

  const chrome =
    screen === "inserts"
      ? insertChrome
      : screen === "box"
        ? binChrome
        : baseplateChrome;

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
        showExport={screen === "inserts" ? chrome.showExport === true : true}
        showHistory={screen === "inserts" ? chrome.showHistory !== false : true}
        onExport={chrome.onExport}
        extraActions={chrome.extraActions}
        tabs={chrome.tabs}
      />
      {screen === "home" ? <HomeScreen onChoose={choose} /> : null}
      {baseplateVisited ? (
        <div
          className={screen === "baseplate" ? "workspace-host" : "workspace-host is-hidden"}
          hidden={screen !== "baseplate"}
        >
          <BaseplateWorkspace
            lengthUnit={lengthUnit}
            onLengthUnitChange={setLengthUnit}
            product="baseplate"
            onProductChange={choose}
            onChromeChange={onBaseplateChrome}
            active={screen === "baseplate"}
          />
        </div>
      ) : null}
      {insertsVisited ? (
        <div
          className={screen === "inserts" ? "workspace-host" : "workspace-host is-hidden"}
          hidden={screen !== "inserts"}
        >
          <CutoutHost
            lengthUnit={lengthUnit}
            onLengthUnitChange={setLengthUnit}
            product="inserts"
            onProductChange={choose}
            onChromeChange={onInsertChrome}
            active={screen === "inserts"}
          />
        </div>
      ) : null}
      {binVisited ? (
        <div
          className={screen === "box" ? "workspace-host" : "workspace-host is-hidden"}
          hidden={screen !== "box"}
        >
          <BinWorkspace
            lengthUnit={lengthUnit}
            onLengthUnitChange={setLengthUnit}
            product="box"
            onProductChange={choose}
            onChromeChange={onBinChrome}
            active={screen === "box"}
          />
        </div>
      ) : null}
    </div>
  );
}
