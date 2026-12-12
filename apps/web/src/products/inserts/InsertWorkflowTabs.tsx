import { LucideIcon } from "../../studio/LucideIcon";

export type InsertMode = "photo" | "layout" | "preview";

export type InsertWorkflowChrome = {
  mode: InsertMode;
  canPreview: boolean;
  onGoTrace: () => void;
  onGoLayout: () => void;
  onGoPreview: () => void;
};

type InsertWorkflowTabsProps = InsertWorkflowChrome;

export function InsertWorkflowTabs({
  mode,
  canPreview,
  onGoTrace,
  onGoLayout,
  onGoPreview,
}: InsertWorkflowTabsProps) {
  return (
    <nav className="topbar-tabs-wrap" aria-label="Cutout workflow">
      <div className="topbar-tabs" role="tablist" aria-label="Cutout steps">
        <button
          type="button"
          role="tab"
          className={mode === "photo" ? "active" : undefined}
          aria-selected={mode === "photo"}
          onClick={onGoTrace}
        >
          Trace
        </button>
        <span className="topbar-tabs-sep" aria-hidden="true">
          <LucideIcon name="chevron-right" className="topbar-tabs-sep-icon" />
        </span>
        <button
          type="button"
          role="tab"
          className={mode === "layout" ? "active" : undefined}
          aria-selected={mode === "layout"}
          onClick={onGoLayout}
        >
          Layout
        </button>
        <span className="topbar-tabs-sep" aria-hidden="true">
          <LucideIcon name="chevron-right" className="topbar-tabs-sep-icon" />
        </span>
        <button
          type="button"
          role="tab"
          className={mode === "preview" ? "active" : undefined}
          aria-selected={mode === "preview"}
          disabled={!canPreview}
          onClick={onGoPreview}
        >
          Preview
        </button>
      </div>
    </nav>
  );
}
