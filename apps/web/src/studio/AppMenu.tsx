import { useEffect, useRef, useState } from "react";
import { DOCS_URL } from "./links";
import { LucideIcon } from "./LucideIcon";
import { openExternal } from "./openExternal";

type AppMenuProps = {
  onImport: () => void;
  onExport: () => void;
  onPreferences: () => void;
  onAbout: () => void;
};

export function AppMenu({
  onImport,
  onExport,
  onPreferences,
  onAbout,
}: AppMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="export-menu app-menu" ref={rootRef}>
      <button
        type="button"
        className="toolbar-btn app-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Menu"
        title="Menu"
        onClick={() => setOpen((current) => !current)}
      >
        <LucideIcon name="menu" />
      </button>
      {open ? (
        <div className="export-dropdown app-menu-dropdown" role="menu">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onImport();
            }}
          >
            <LucideIcon name="folder-input" className="menu-item-icon" />
            Import library…
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onExport();
            }}
          >
            <LucideIcon name="folder-output" className="menu-item-icon" />
            Export library…
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onPreferences();
            }}
          >
            <LucideIcon name="settings" className="menu-item-icon" />
            Preferences…
          </button>
          <div className="app-menu-sep" role="separator" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              void openExternal(DOCS_URL);
            }}
          >
            <LucideIcon name="book-open" className="menu-item-icon" />
            Help
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onAbout();
            }}
          >
            <LucideIcon name="info" className="menu-item-icon" />
            About
          </button>
        </div>
      ) : null}
    </div>
  );
}
