import { useEffect, useRef, useState } from "react";
import type { LengthUnit } from "../units";
import type { StudioExportFormat, StudioProduct, StudioScreen } from "./types";
import { AppMenu } from "./AppMenu";
import { BrandMark } from "./BrandMark";
import { LucideIcon } from "./LucideIcon";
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
  "prusa-3mf": "Prusa 3MF",
  solidcraft: "SolidCraft",
  png: "PNG",
};

const EXPORT_FORMAT_ICON: Record<
  Exclude<StudioExportFormat, "bambu-3mf" | "prusa-3mf">,
  string
> = {
  stl: "box",
  step: "cuboid",
  png: "image",
  solidcraft: "component",
};

function workspaceLabel(screen: StudioScreen, projectTitle?: string): string {
  if (screen === "about") {
    return "About";
  }
  if (screen === "home") {
    return "";
  }
  return projectTitle || PRODUCT_LABEL[screen];
}

function ExportFormatIcon({ format }: { format: StudioExportFormat }) {
  if (format === "bambu-3mf" || format === "prusa-3mf") {
    return <span className="menu-item-icon three-mf-icon" aria-hidden="true" />;
  }
  return <LucideIcon name={EXPORT_FORMAT_ICON[format]} className="menu-item-icon" />;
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
  projectTitle?: string;
  onSaveDesign?: (title: string) => Promise<void>;
  onImportLibrary: () => void;
  onExportLibrary: () => void;
  onOpenPreferences: () => void;
  onOpenAbout: () => void;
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
  projectTitle,
  onSaveDesign,
  onImportLibrary,
  onExportLibrary,
  onOpenPreferences,
  onOpenAbout,
}: StudioTopbarProps) {
  const [exportOpen, setExportOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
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

  const openSave = () => {
    setSaveName(projectTitle ?? "");
    setSaveError(null);
    setSaveOpen(true);
  };

  const submitSave = async () => {
    if (!onSaveDesign || saving) {
      return;
    }
    const name = saveName.trim();
    if (!name) {
      setSaveError("Enter a name.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await onSaveDesign(name);
      setSaveOpen(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!saveOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) {
        setSaveOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [saveOpen, saving]);

  useEffect(() => {
    if (isHome || !onSaveDesign) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "s") {
        return;
      }
      event.preventDefault();
      if (!saveOpen) {
        openSave();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isHome, onSaveDesign, projectTitle, saveOpen]);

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
    <>
    <header className={`topbar${isHome ? " is-home" : ""}`}>
      <div className="brand">
        {isHome ? (
          <div className="brand-lockup">
            <BrandMark className="brand-mark" />
            <h1 className="brand-name">Gridfinity Foundry</h1>
          </div>
        ) : (
          <div className="brand-lockup">
            <button type="button" className="brand-home" onClick={onGoHome}>
              <span className="brand-lockup">
                <BrandMark className="brand-mark" />
                <span className="brand-copy">
                  <h1 className="brand-name">Gridfinity Foundry</h1>
                  <p className="brand-product">{workspaceLabel(screen, projectTitle)}</p>
                </span>
              </span>
            </button>
          </div>
        )}
      </div>
      {insertWorkflow ? <InsertWorkflowTabs {...insertWorkflow} /> : null}
      {meshWorkflow ? <MeshCutoutWorkflowTabs {...meshWorkflow} /> : null}
      <div className="topbar-actions">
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
        {isHome ? null : (
          <>
          {showHistory ? (
            <>
              <button
                type="button"
                className="toolbar-btn"
                onClick={onUndo}
                disabled={!canUndo}
                title="Undo (⌘Z)"
              >
                <LucideIcon name="undo-2" />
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
                  <LucideIcon name="redo-2" />
                  Redo
                </button>
              ) : null}
            </>
          ) : null}
          {onSaveDesign ? (
            <button
              type="button"
              className="toolbar-btn"
              onClick={openSave}
              title="Save (⌘S)"
            >
              Save
            </button>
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
              <LucideIcon name="upload" />
              {exportFormats.length === 1 && exportFormats[0] === "png"
                ? "Export PNG"
                : exportFormats.length === 1 && exportFormats[0] === "stl"
                  ? "Export STL"
                  : "Export"}
              {exportFormats.length > 1 ? (
                <LucideIcon name="chevron-down" className="export-caret" />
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
                    <ExportFormatIcon format={format} />
                    {EXPORT_FORMAT_LABEL[format]}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          ) : null}
          </>
        )}
        <AppMenu
          onImport={onImportLibrary}
          onExport={onExportLibrary}
          onPreferences={onOpenPreferences}
          onAbout={onOpenAbout}
        />
      </div>
    </header>
    {saveOpen ? (
      <div
        className="library-dialog-backdrop"
        role="presentation"
        onClick={() => {
          if (!saving) {
            setSaveOpen(false);
          }
        }}
      >
        <form
          className="library-dialog"
          role="dialog"
          aria-labelledby="save-design-title"
          onClick={(event) => event.stopPropagation()}
          onSubmit={(event) => {
            event.preventDefault();
            void submitSave();
          }}
        >
          <h2 id="save-design-title">Save design</h2>
          <label className="field">
            <span>Name</span>
            <input
              value={saveName}
              autoFocus
              onChange={(event) => setSaveName(event.target.value)}
            />
          </label>
          <p className="field-note">
            A new name is stored as its own design. The same name updates the one you have open.
          </p>
          {saveError ? <p className="error">{saveError}</p> : null}
          <div className="library-dialog-actions">
            <button
              type="button"
              onClick={() => setSaveOpen(false)}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="primary" disabled={saving}>
              Save
            </button>
          </div>
        </form>
      </div>
    ) : null}
    </>
  );
}
