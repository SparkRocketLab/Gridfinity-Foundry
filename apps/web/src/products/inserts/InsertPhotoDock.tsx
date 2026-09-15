import type { Tool, ToolOutlineIssue } from "@gridfinity-studio/document";
import type { PaperPresetId } from "@gridfinity-studio/vision";
import type { PhotoAction } from "./PhotoCanvas";
import {
  issuePrimaryToolId,
  outlineIssueMessage,
} from "./insertIssues";

export type InsertPhotoDockProps = {
  paper: PaperPresetId;
  action: PhotoAction;
  hasPhoto: boolean;
  hasCalibration: boolean;
  hasPaperCorners: boolean;
  photoTools: Tool[];
  selectedToolId: string | null;
  selected: Tool | undefined;
  selectedVertex: {
    toolId: string;
    outlineIndex: number;
    pointIndex: number;
  } | null;
  traceIssueIds: Set<string>;
  traceIssues: ToolOutlineIssue[];
  pendingPoints: { x: number; y: number }[];
  error: string | null;
  traceStatus: string | null;
  saveNotice: string | null;
  onPaperChange: (paper: PaperPresetId) => void;
  onFocusPaperEdit: () => void;
  onFocusToolEdit: (toolId?: string) => void;
  onFindTools: () => void;
  onAddTool: () => void;
  onRenameTool: (toolId: string, name: string) => void;
  onDeleteToolPoint: (
    toolId: string,
    outlineIndex: number,
    pointIndex: number,
  ) => void;
  onDeleteTool: (toolId: string) => void;
};

export function InsertPhotoDock({
  paper,
  action,
  hasPhoto,
  hasCalibration,
  hasPaperCorners,
  photoTools,
  selectedToolId,
  selected,
  selectedVertex,
  traceIssueIds,
  traceIssues,
  pendingPoints,
  error,
  traceStatus,
  saveNotice,
  onPaperChange,
  onFocusPaperEdit,
  onFocusToolEdit,
  onFindTools,
  onAddTool,
  onRenameTool,
  onDeleteToolPoint,
  onDeleteTool,
}: InsertPhotoDockProps) {
  return (
    <>
      <section>
        <label className="field">
          <span>Paper size</span>
          <span className="field-shell">
            <select
              value={paper}
              onChange={(e) => onPaperChange(e.target.value as PaperPresetId)}
            >
              <option value="letter">Letter</option>
              <option value="a4">A4</option>
            </select>
          </span>
        </label>
      </section>
      <section>
        <h2>Edit</h2>
        <div className="mode-switch" role="tablist" aria-label="What to edit">
          <button
            type="button"
            role="tab"
            className={
              action === "edit-paper" || action === "calibrate-paper"
                ? "active"
                : undefined
            }
            aria-selected={
              action === "edit-paper" || action === "calibrate-paper"
            }
            disabled={!hasPhoto}
            onClick={onFocusPaperEdit}
          >
            Paper
          </button>
          <button
            type="button"
            role="tab"
            className={
              action === "edit-points" || action === "add-tool"
                ? "active"
                : undefined
            }
            aria-selected={action === "edit-points" || action === "add-tool"}
            disabled={!hasCalibration}
            onClick={() => onFocusToolEdit()}
          >
            Tool
          </button>
        </div>
      </section>
      <section>
        <h2>Tools</h2>
        <button
          type="button"
          className="primary"
          disabled={!hasCalibration || !hasPaperCorners}
          onClick={onFindTools}
        >
          Find tools
        </button>
        <button type="button" disabled={!hasCalibration} onClick={onAddTool}>
          Add tool
        </button>
        {photoTools.length === 0 ? (
          <p className="hint">
            Find tools on the page, or add one by clicking it.
          </p>
        ) : (
          <>
            <ul className="tool-list">
              {photoTools.map((tool) => (
                <li
                  key={tool.id}
                  className={
                    [
                      tool.id === selectedToolId ? "is-selected" : undefined,
                      traceIssueIds.has(tool.id) ? "has-issue" : undefined,
                    ]
                      .filter(Boolean)
                      .join(" ") || undefined
                  }
                  onClick={() => onFocusToolEdit(tool.id)}
                >
                  <input
                    value={tool.name}
                    aria-label="Tool name"
                    onFocus={() => onFocusToolEdit(tool.id)}
                    onChange={(e) => onRenameTool(tool.id, e.target.value)}
                  />
                </li>
              ))}
            </ul>
            {traceIssues.length > 0 ? (
              <ul className="layout-issues">
                {traceIssues.map((issue, index) => (
                  <li key={`${issue.kind}-${index}`}>
                    <button
                      type="button"
                      className="issue-link"
                      onClick={() =>
                        onFocusToolEdit(issuePrimaryToolId(issue))
                      }
                    >
                      {outlineIssueMessage(issue, "trace")}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
        {selected && action === "edit-points" ? (
          <div className="tool-actions">
            <button
              type="button"
              className={
                selectedVertex && selectedVertex.toolId === selected.id
                  ? "primary"
                  : undefined
              }
              disabled={
                !selectedVertex || selectedVertex.toolId !== selected.id
              }
              onClick={() => {
                if (!selectedVertex) {
                  return;
                }
                onDeleteToolPoint(
                  selectedVertex.toolId,
                  selectedVertex.outlineIndex,
                  selectedVertex.pointIndex,
                );
              }}
            >
              {selectedVertex && selectedVertex.toolId === selected.id
                ? "Remove point"
                : "Click a point to delete"}
            </button>
            <button type="button" onClick={() => onDeleteTool(selected.id)}>
              Delete tool
            </button>
          </div>
        ) : null}
        {error ? <p className="error">{error}</p> : null}
        {traceStatus ? <p className="hint">{traceStatus}</p> : null}
        {saveNotice ? <p className="hint">{saveNotice}</p> : null}
        {action === "calibrate-paper" ? (
          <p className="hint">
            Click corner {pendingPoints.length + 1} of 4, starting bottom-left
          </p>
        ) : null}
      </section>
    </>
  );
}
