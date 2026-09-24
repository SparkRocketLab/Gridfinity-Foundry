export type MeshCutoutMode = "upload" | "orient" | "layout" | "preview";

export type MeshCutoutWorkflowChrome = {
  mode: MeshCutoutMode;
  canPreview: boolean;
  canOrient: boolean;
  onGoUpload: () => void;
  onGoOrient: () => void;
  onGoLayout: () => void;
  onGoPreview: () => void;
};

type MeshCutoutWorkflowTabsProps = MeshCutoutWorkflowChrome;

function TabSep() {
  return (
    <span className="topbar-tabs-sep" aria-hidden="true">
      <svg viewBox="0 0 8 12" width="8" height="12">
        <path
          d="M1.5 1.5 6 6 1.5 10.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function MeshCutoutWorkflowTabs({
  mode,
  canPreview,
  canOrient,
  onGoUpload,
  onGoOrient,
  onGoLayout,
  onGoPreview,
}: MeshCutoutWorkflowTabsProps) {
  return (
    <nav className="topbar-tabs-wrap" aria-label="3D Cutout workflow">
      <div className="topbar-tabs" role="tablist" aria-label="3D Cutout steps">
        <button
          type="button"
          role="tab"
          className={mode === "upload" ? "active" : undefined}
          aria-selected={mode === "upload"}
          onClick={onGoUpload}
        >
          Upload
        </button>
        <TabSep />
        <button
          type="button"
          role="tab"
          className={mode === "orient" ? "active" : undefined}
          aria-selected={mode === "orient"}
          disabled={!canOrient}
          onClick={onGoOrient}
        >
          Orient
        </button>
        <TabSep />
        <button
          type="button"
          role="tab"
          className={mode === "layout" ? "active" : undefined}
          aria-selected={mode === "layout"}
          disabled={!canOrient}
          onClick={onGoLayout}
        >
          Layout
        </button>
        <TabSep />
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
