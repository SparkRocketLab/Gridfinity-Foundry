import { useEffect, useRef, useState } from "react";
import type { LengthUnit } from "../units";
import type { StudioExportFormat, StudioProduct, StudioScreen } from "./types";
import { BrandMark } from "./BrandMark";
import { ThemeToggle } from "./ThemeToggle";
import { InsertWorkflowTabs } from "../products/inserts/InsertWorkflowTabs";
import type { InsertWorkflowChrome } from "../products/inserts/InsertWorkflowTabs";
import { MeshCutoutWorkflowTabs } from "../products/meshCutout/MeshCutoutWorkflowTabs";
import type { MeshCutoutWorkflowChrome } from "../products/meshCutout/MeshCutoutWorkflowTabs";

const PRODUCT_LABEL: Record<StudioProduct, string> = {
  baseplate: "Baseplate",
  inserts: "Cutout",
  box: "Bin",
  labels: "Labels",
  collection: "Collection",
  meshCutout: "3D Cutout",
};

const EXPORT_FORMAT_LABEL: Record<StudioExportFormat, string> = {
  stl: "STL",
  step: "STEP",
  "bambu-3mf": "Bambu 3MF",
  png: "PNG",
};

function UndoIcon() {
  return (
    <svg className="toolbar-icon" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M4.5 6.5 H10.5 A3.5 3.5 0 0 1 14 10 v0 A3.5 3.5 0 0 1 10.5 13.5 H9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4.5 6.5 7 4 M4.5 6.5 7 9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function RedoIcon() {
  return (
    <svg className="toolbar-icon" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M11.5 6.5 H5.5 A3.5 3.5 0 0 0 2 10 v0 A3.5 3.5 0 0 0 5.5 13.5 H7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11.5 6.5 9 4 M11.5 6.5 9 9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ExportIcon() {
  return (
    <svg className="toolbar-icon" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M8 2.5 V10"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M5 5.5 8 2.5 11 5.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M3 10.5 V13.5 H13 V10.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type StudioTopbarProps = {
  screen: StudioScreen;
  onGoHome: () => void;
  lengthUnit: LengthUnit;
  onLengthUnitChange: (unit: LengthUnit) => void;
  canUndo: boolean;
  canRedo?: boolean;
  onUndo: () => void;
  onRedo?: () => void;
  canExport: boolean;
  showExport?: boolean;
  showHistory?: boolean;
  onExport: (format: StudioExportFormat) => void | Promise<void>;
  insertWorkflow?: InsertWorkflowChrome;
  meshWorkflow?: MeshCutoutWorkflowChrome;
  showUnits?: boolean;
  exportFormats?: StudioExportFormat[];
};

export function StudioTopbar({
  screen,
  onGoHome,
  lengthUnit,
  onLengthUnitChange,
  canUndo,
  canRedo = false,
  onUndo,
  onRedo,
  canExport,
  showExport = true,
  showHistory = true,
  onExport,
  insertWorkflow,
  meshWorkflow,
  showUnits = true,
  exportFormats = ["stl", "step"],
}: StudioTopbarProps) {
  const [exportOpen, setExportOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const isHome = screen === "home";

  useEffect(() => {
    if (!exportOpen) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(event.target as Node)
      ) {
        setExportOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExportOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [exportOpen]);

  useEffect(() => {
    if (!showExport) {
      setExportOpen(false);
    }
  }, [showExport]);

  useEffect(() => {
    if (isHome || !showHistory) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") {
        return;
      }
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        return;
      }
      event.preventDefault();
      if (event.shiftKey) {
        onRedo?.();
      } else {
        onUndo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isHome, showHistory, onUndo, onRedo]);

  return (
    <header className={`topbar${isHome ? " is-home" : ""}`}>
      <div className="brand">
        {isHome ? (
          <div className="brand-lockup">
            <BrandMark className="brand-mark" />
            <h1 className="brand-name">Gridfinity Studio</h1>
          </div>
        ) : (
          <button type="button" className="brand-home" onClick={onGoHome}>
            <span className="brand-lockup">
              <BrandMark className="brand-mark" />
              <span className="brand-copy">
                <h1 className="brand-name">Gridfinity Studio</h1>
                <p className="brand-product">{PRODUCT_LABEL[screen]}</p>
              </span>
            </span>
          </button>
        )}
      </div>
      {insertWorkflow ? <InsertWorkflowTabs {...insertWorkflow} /> : null}
      {meshWorkflow ? <MeshCutoutWorkflowTabs {...meshWorkflow} /> : null}
      <div className="topbar-actions">
        <ThemeToggle />
        {isHome ? null : (
          <>
          {showUnits ? (
          <div className="unit-toggle" role="group" aria-label="Length units">
            <button
              type="button"
              className={lengthUnit === "mm" ? "active" : undefined}
              aria-pressed={lengthUnit === "mm"}
              onClick={() => onLengthUnitChange("mm")}
            >
              mm
            </button>
            <button
              type="button"
              className={lengthUnit === "in" ? "active" : undefined}
              aria-pressed={lengthUnit === "in"}
              onClick={() => onLengthUnitChange("in")}
            >
              in
            </button>
          </div>
          ) : null}
          {showHistory ? (
            <>
              <button
                type="button"
                className="toolbar-btn"
                onClick={onUndo}
                disabled={!canUndo}
                title="Undo (⌘Z)"
              >
                <UndoIcon />
                Undo
              </button>
              {onRedo ? (
                <button
                  type="button"
                  className="toolbar-btn"
                  onClick={onRedo}
                  disabled={!canRedo}
                  title="Redo (⇧⌘Z)"
                >
                  <RedoIcon />
                  Redo
                </button>
              ) : null}
            </>
          ) : null}
          {showExport ? (
          <div className="export-menu" ref={exportMenuRef}>
            <button
              type="button"
              className="primary export-trigger"
              aria-haspopup={exportFormats.length > 1 ? "menu" : undefined}
              aria-expanded={exportFormats.length > 1 ? exportOpen : undefined}
              disabled={!canExport}
              onClick={() => {
                if (exportFormats.length === 1) {
                  void onExport(exportFormats[0]!);
                  return;
                }
                setExportOpen((open) => !open);
              }}
            >
              <ExportIcon />
              {exportFormats.length === 1 && exportFormats[0] === "png"
                ? "Export PNG"
                : exportFormats.length === 1 && exportFormats[0] === "stl"
                  ? "Export STL"
                  : "Export"}
              {exportFormats.length > 1 ? (
                <span className="export-caret" aria-hidden="true" />
              ) : null}
            </button>
            {exportOpen && exportFormats.length > 1 ? (
              <div className="export-dropdown" role="menu">
                {exportFormats.map((format) => (
                  <button
                    key={format}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExportOpen(false);
                      void onExport(format);
                    }}
                  >
                    {EXPORT_FORMAT_LABEL[format]}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          ) : null}
          </>
        )}
      </div>
    </header>
  );
}
