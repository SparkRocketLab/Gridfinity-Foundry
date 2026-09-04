import { useEffect, useMemo, useRef, useState } from "react";
import {
  DocumentSession,
  configureBaseplateCommand,
} from "@gridfinity-studio/app-core";
import { createEmptyDocument } from "@gridfinity-studio/document";
import {
  DEFAULT_BUILD_PLATE_MM,
  baseplateOuterSizeMm,
  buildBaseplateFeature,
  clampBuildPlateMm,
  clampGridSizeMm,
  clampUnitCount,
  splitBaseplatePlan,
} from "@gridfinity-studio/gridfinity";
import {
  baseplateExportFilename,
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
        buildPlateWidthMm: DEFAULT_BUILD_PLATE_MM,
        buildPlateDepthMm: DEFAULT_BUILD_PLATE_MM,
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
  const [buildPlateWidth, setBuildPlateWidth] = useState(DEFAULT_BUILD_PLATE_MM);
  const [buildPlateDepth, setBuildPlateDepth] = useState(DEFAULT_BUILD_PLATE_MM);
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const plate = doc.features.find((f) => f.kind === "baseplate");
  const plan =
    plate && plate.kind === "baseplate"
      ? splitBaseplatePlan({
          unitsX: plate.unitsX,
          unitsY: plate.unitsY,
          buildPlateWidthMm: plate.buildPlateWidthMm,
          buildPlateDepthMm: plate.buildPlateDepthMm,
          profile: doc.gridfinity,
        })
      : null;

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
            buildPlateWidthMm: clampBuildPlateMm(buildPlateWidth),
            buildPlateDepthMm: clampBuildPlateMm(buildPlateDepth),
          }),
        ),
      );
    }, 150);
    return () => window.clearTimeout(handle);
  }, [gridSize, columns, rows, buildPlateWidth, buildPlateDepth, session]);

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

  const syncFromDoc = (next: typeof doc) => {
    setDoc(next);
    setGridSize(next.gridfinity.gridSizeMm);
    const base = next.features.find((f) => f.kind === "baseplate");
    if (base?.kind === "baseplate") {
      setColumns(base.unitsX);
      setRows(base.unitsY);
      setBuildPlateWidth(base.buildPlateWidthMm);
      setBuildPlateDepth(base.buildPlateDepthMm);
    }
  };

  const undo = () => {
    const next = session.undo();
    skipDebounce.current = true;
    syncFromDoc(next);
  };

  const download = async () => {
    if (!evaluation || !plate || plate.kind !== "baseplate") {
      return;
    }
    try {
      const multi = evaluation.meshPreview.length > 1;
      const file = await exportModel(evaluation, "stl", {
        filename: baseplateExportFilename(
          plate.unitsX,
          plate.unitsY,
          doc.gridfinity.gridSizeMm,
          multi,
        ),
        splitZip: multi,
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

  const multiPart =
    (evaluation?.meshPreview.length ?? 0) > 1 ||
    (plan != null && plan.segments.length > 1);
  const downloadLabel = multiPart ? "Download ZIP" : "Download STL";

  return (
    <div className="shell studio">
      <header className="hero compact">
        <p className="eyebrow">Gridfinity Studio</p>
        <h1>Baseplate generator</h1>
        <p className="lede">
          Set the total grid and your printer bed. Oversized plates split into
          printable segments automatically.
        </p>
      </header>

      <div className="studio-layout">
        <aside className="controls panel">
          <section>
            <h2>Grid</h2>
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
            <h2>Build plate</h2>
            <label className="field">
              <span>Width (mm)</span>
              <input
                type="number"
                min={40}
                max={600}
                step={1}
                value={buildPlateWidth}
                onChange={(e) => setBuildPlateWidth(Number(e.target.value))}
              />
            </label>
            <label className="field">
              <span>Depth (mm)</span>
              <input
                type="number"
                min={40}
                max={600}
                step={1}
                value={buildPlateDepth}
                onChange={(e) => setBuildPlateDepth(Number(e.target.value))}
              />
            </label>
          </section>

          <section>
            <h2>Dimensions</h2>
            {outer ? (
              <p>
                Total {outer.widthMm.toFixed(1)} × {outer.depthMm.toFixed(1)} ×{" "}
                {outer.heightMm.toFixed(1)} mm
              </p>
            ) : (
              <p>No baseplate yet</p>
            )}
            {plan ? (
              <p>
                {plan.segments.length} segment
                {plan.segments.length === 1 ? "" : "s"}
                {" · "}
                max {plan.maxCellsX}×{plan.maxCellsY} per bed
              </p>
            ) : null}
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
              onClick={() => void download()}
              disabled={!evaluation?.meshPreview.length}
            >
              {downloadLabel}
            </button>
          </div>
        </aside>

        <BaseplateViewport meshes={evaluation?.meshPreview ?? []} />
      </div>
    </div>
  );
}
