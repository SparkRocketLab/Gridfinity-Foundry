import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { BaseplateWorkspace } from "./products/baseplate/BaseplateWorkspace";
import { HomeScreen } from "./studio/HomeScreen";
import { StudioTopbar } from "./studio/Topbar";
import type { StudioProduct, StudioScreen, WorkspaceChrome } from "./studio/types";
import type { LengthUnit } from "./units";

const InsertWorkspace = lazy(async () => {
  const mod = await import("./products/inserts/InsertWorkspace");
  return { default: mod.InsertWorkspace };
});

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
  const [lengthUnit, setLengthUnit] = useState<LengthUnit>("mm");
  const [baseplateChrome, setBaseplateChrome] = useState<WorkspaceChrome>(EMPTY_CHROME);
  const [insertChrome, setInsertChrome] = useState<WorkspaceChrome>(EMPTY_INSERT_CHROME);

  useEffect(() => {
    if (screen === "baseplate") {
      setBaseplateVisited(true);
    }
    if (screen === "inserts") {
      setInsertsVisited(true);
    }
  }, [screen]);

  const onBaseplateChrome = useCallback((chrome: WorkspaceChrome) => {
    setBaseplateChrome(chrome);
  }, []);
  const onInsertChrome = useCallback((chrome: WorkspaceChrome) => {
    setInsertChrome(chrome);
  }, []);

  const choose = (product: StudioProduct) => {
    setScreen(product);
  };

  const chrome = screen === "inserts" ? insertChrome : baseplateChrome;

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
          <Suspense
            fallback={
              <div className="upload-gate">
                <p className="upload-gate-status">Loading Cutout…</p>
              </div>
            }
          >
            <InsertWorkspace
              lengthUnit={lengthUnit}
              onLengthUnitChange={setLengthUnit}
              product="inserts"
              onProductChange={choose}
              onChromeChange={onInsertChrome}
              active={screen === "inserts"}
            />
          </Suspense>
        </div>
      ) : null}
    </div>
  );
}
