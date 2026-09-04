import { useEffect, useMemo, useRef, useState } from "react";
import {
  DocumentSession,
  configureBaseplateCommand,
} from "@gridfinity-studio/app-core";
import { createEmptyDocument } from "@gridfinity-studio/document";
import {
  baseplateOuterSizeMm,
  buildBaseplateFeature,
  clampGridSizeMm,
  clampUnitCount,
} from "@gridfinity-studio/gridfinity";
import {
  baseplateStlFilename,
  exportModel,
} from "@gridfinity-studio/exporters";
import type { EvaluationResult } from "@gridfinity-studio/geometry";
import { createStudioGeometryKernel } from "./geometry/createKernel";
import { BaseplateViewport } from "./geometry/BaseplateViewport";

function createInitialSession(): DocumentSession {
  const doc = createEmptyDocument({ title: "Baseplate" });
  return new DocumentSession({
    ...doc,
    features: [
      buildBaseplateFeature({
        unitsX: 3,
        unitsY: 2,
        magnets: false,
        id: "baseplate",
      }),
    ],
  });
}

export function App() {
  const session = useMemo(() => createInitialSession(), []);
  const kernel = useMemo(() => createStudioGeometryKernel(), []);
  const skipDebounce = useRef(true);
  const [doc, setDoc] = useState(session.Document);
  const [gridSize, setGridSize] = useState(42);
  const [columns, setColumns] = useState(3);
  const [rows, setRows] = useState(2);
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const plate = doc.features.find((f) => f.kind === "baseplate");
  const outer = plate
    ? baseplateOuterSizeMm(plate.unitsX, plate.unitsY, doc.gridfinity)
    : null;

  useEffect(() => {
    if (skipDebounce.current) {
      skipDebounce.current = false;
      return;
    }
    const handle = window.setTimeout(() => {
      setDoc(
        session.dispatch(
          configureBaseplateCommand({
            gridSizeMm: clampGridSizeMm(gridSize),
            unitsX: clampUnitCount(columns),
            unitsY: clampUnitCount(rows),
            magnets: false,
          }),
        ),
      );
    }, 150);
    return () => window.clearTimeout(handle);
  }, [gridSize, columns, rows, session]);

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError(null);
    void kernel
      .evaluate(doc)
      .then((result) => {
        if (!cancelled) {
          setEvaluation(result);
          setBusy(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Evaluation failed");
          setBusy(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [doc, kernel]);

  const undo = () => {
    const next = session.undo();
    skipDebounce.current = true;
    setDoc(next);
    setGridSize(next.gridfinity.gridSizeMm);
    const base = next.features.find((f) => f.kind === "baseplate");
    if (base?.kind === "baseplate") {
      setColumns(base.unitsX);
      setRows(base.unitsY);
    }
  };

  const downloadStl = async () => {
    if (!evaluation || !plate || plate.kind !== "baseplate") {
      return;
    }
    try {
      const file = await exportModel(evaluation, "stl", {
        filename: baseplateStlFilename(
          plate.unitsX,
          plate.unitsY,
          doc.gridfinity.gridSizeMm,
        ),
      });
      const blob = new Blob([new Uint8Array(file.bytes)], {
        type: file.mimeType,
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = file.filename;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    }
  };

  return (
    <div className="shell studio">
      <header className="hero compact">
        <p className="eyebrow">Gridfinity Studio</p>
        <h1>Baseplate generator</h1>
        <p className="lede">
          Choose grid pitch and plate size. Geometry stays document-driven; the
          viewport only shows the evaluated mesh.
        </p>
      </header>

      <div className="studio-layout">
        <aside className="controls panel">
          <section>
            <h2>Parameters</h2>
            <label className="field">
              <span>Grid size (mm)</span>
              <input
                type="number"
                min={10}
                max={100}
                step={0.5}
                value={gridSize}
                onChange={(e) => setGridSize(Number(e.target.value))}
              />
            </label>
            <label className="field">
              <span>Columns</span>
              <input
                type="number"
                min={1}
                max={50}
                step={1}
                value={columns}
                onChange={(e) => setColumns(Number(e.target.value))}
              />
            </label>
            <label className="field">
              <span>Rows</span>
              <input
                type="number"
                min={1}
                max={50}
                step={1}
                value={rows}
                onChange={(e) => setRows(Number(e.target.value))}
              />
            </label>
          </section>

          <section>
            <h2>Dimensions</h2>
            {outer ? (
              <p>
                {outer.widthMm.toFixed(1)} × {outer.depthMm.toFixed(1)} ×{" "}
                {outer.heightMm.toFixed(1)} mm
              </p>
            ) : (
              <p>No baseplate yet</p>
            )}
            <p className="note">
              {busy ? "Updating mesh…" : "Mesh ready"}
              {evaluation?.diagnostics[0]
                ? ` · ${evaluation.diagnostics[0].message}`
                : ""}
            </p>
            {error ? <p className="error">{error}</p> : null}
          </section>

          <div className="actions">
            <button type="button" onClick={undo} disabled={!session.CanUndo}>
              Undo
            </button>
            <button
              type="button"
              onClick={() => void downloadStl()}
              disabled={!evaluation?.meshPreview.length}
            >
              Download STL
            </button>
          </div>
        </aside>

        <BaseplateViewport meshes={evaluation?.meshPreview ?? []} />
      </div>
    </div>
  );
}
