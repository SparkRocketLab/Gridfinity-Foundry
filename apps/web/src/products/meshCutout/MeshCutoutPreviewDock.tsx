import type { EvaluationResult } from "@gridfinity-studio/geometry";
import {
  GeometryPipelineStatus,
  meshPipelineStatus,
  solidPipelineStatus,
  type SolidProgress,
} from "../../studio/GeometryPipelineStatus";
import type { MeshBuildProgress } from "../../studio/useGeometryPipeline";

type MeshCutoutPreviewDockProps = {
  binColor: string;
  insertColor: string;
  busy: boolean;
  meshProgress: MeshBuildProgress | null;
  solidProgress: SolidProgress;
  error: string | null;
  diagnostics: EvaluationResult["diagnostics"];
  modelName: string | null;
  binLabel: string | null;
  hasMesh: boolean;
  onBinColorChange: (color: string) => void;
  onInsertColorChange: (color: string) => void;
};

export function MeshCutoutPreviewDock({
  binColor,
  insertColor,
  busy,
  meshProgress,
  solidProgress,
  error,
  diagnostics,
  modelName,
  binLabel,
  hasMesh,
  onBinColorChange,
  onInsertColorChange,
}: MeshCutoutPreviewDockProps) {
  const notes = diagnostics.filter(
    (d) => d.severity === "warning" || d.severity === "error",
  );
  const meshStatus = error
    ? { phase: "error" as const, label: error, fraction: 0 }
    : meshPipelineStatus(busy, meshProgress);

  return (
    <section>
      <h2>Preview</h2>
      <p className="hint">
        Orbit the insert to inspect the cavity. Export STL or STEP from the top
        bar. Use Orient to switch between 3D mesh cut (Z-sweep) and 2D outline
        (flat floor).
      </p>

      {modelName || binLabel ? (
        <p className="hint">
          {modelName ? <>Model: {modelName}</> : null}
          {modelName && binLabel ? " · " : null}
          {binLabel ? <>Bin: {binLabel}</> : null}
        </p>
      ) : null}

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

      <section className="dock-status">
        <span className="field-label">Mesh build</span>
        <GeometryPipelineStatus
          mesh={meshStatus}
          solid={solidPipelineStatus(busy, solidProgress)}
        />
        {!busy && !error && !hasMesh ? (
          <p className="hint">No preview mesh yet.</p>
        ) : null}
      </section>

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

      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
