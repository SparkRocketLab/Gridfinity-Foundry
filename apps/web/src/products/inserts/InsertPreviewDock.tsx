import type { ToolOutlineIssue } from "@gridfinity-studio/document";
import type { EvaluationResult } from "@gridfinity-studio/geometry";
import { isBoundsWarning, outlineIssueMessage } from "./insertIssues";

type InsertPreviewDockProps = {
  binColor: string;
  insertColor: string;
  busy: boolean;
  layoutIssues: ToolOutlineIssue[];
  diagnostics: EvaluationResult["diagnostics"];
  error: string | null;
  onBinColorChange: (color: string) => void;
  onInsertColorChange: (color: string) => void;
};

export function InsertPreviewDock({
  binColor,
  insertColor,
  busy,
  layoutIssues,
  diagnostics,
  error,
  onBinColorChange,
  onInsertColorChange,
}: InsertPreviewDockProps) {
  const notes = diagnostics.filter(
    (item) => item.severity === "warning" || item.severity === "error",
  );
  return (
    <section>
      <h2>Preview</h2>
      <p className="hint">
        Orbit the insert to inspect cutouts. Export STL or STEP from the top bar.
      </p>
      <label className="field color-field">
        <span>Bin color</span>
        <input
          type="color"
          value={binColor}
          aria-label="Bin color"
          onChange={(e) => onBinColorChange(e.target.value)}
        />
      </label>
      <label className="field color-field">
        <span>Insert color</span>
        <input
          type="color"
          value={insertColor}
          aria-label="Insert color"
          onChange={(e) => onInsertColorChange(e.target.value)}
        />
      </label>
      {busy ? <p className="hint">Updating mesh…</p> : null}
      {layoutIssues.length > 0 ? (
        <ul className="layout-issues">
          {layoutIssues.map((issue, index) => (
            <li
              key={`${issue.kind}-${index}`}
              className={isBoundsWarning(issue) ? "is-warn" : undefined}
            >
              {outlineIssueMessage(issue, "layout")}
            </li>
          ))}
        </ul>
      ) : null}
      {notes.length > 0 ? (
        <ul className="layout-issues">
          {notes.map((note, index) => (
            <li
              key={`${note.severity}-${index}`}
              className={note.severity === "warning" ? "is-warn" : undefined}
            >
              {note.message}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p className="error">{error}</p> : null}
    </section>
  );
}
