import { useEffect, useMemo, useRef, useState } from "react";
import {
  DocumentSession,
  addBinShellCommand,
  binShellFeatures,
  configureStandaloneBinCommand,
  removeBinShellCommand,
} from "@gridfinity-studio/app-core";
import {
  BIN_FRONT_SIDES,
  BIN_LABEL_STYLES,
  BIN_STYLES,
  LIP_DESIGNS,
  createEmptyDocument,
  type BinFrontSide,
  type BinLabelStyle,
  type BinStyle,
  type LipDesign,
} from "@gridfinity-studio/document";
import {
  DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
  DEFAULT_BIN_WALL_THICKNESS_MM,
  buildBinShellFeature,
  clampCompartmentCount,
  clampInsertHeightUnits,
  clampInteriorWallThicknessMm,
  clampUnitCount,
  clampWallThicknessMm,
  footprintMm,
  heightMm,
} from "@gridfinity-studio/gridfinity";
import { binExportFilename, exportModel } from "@gridfinity-studio/exporters";
import {
  isEvaluationCancelled,
  type EvaluationResult,
} from "@gridfinity-studio/geometry";
import { createStudioGeometryKernel } from "../../geometry/createKernel";
import { BaseplateViewport } from "../../geometry/BaseplateViewport";
import {
  colorInsertMeshes,
  DEFAULT_BIN_COLOR,
  DEFAULT_INSERT_COLOR,
} from "../inserts/colorInsertMeshes";
import {
  displayToMm,
  lengthBound,
  lengthLabel,
  lengthStep,
  mmToDisplay,
} from "../../units";
import {
  ExportDialog,
  createExportUi,
  exportDialogTitle,
  holdCompletedExport,
  triggerBrowserDownload,
  waitForPaint,
  type ExportUiState,
} from "../../studio/ExportDialog";
import {
  GeometryPipelineStatus,
  meshPipelineStatus,
  solidPipelineStatus,
  type SolidProgress,
} from "../../studio/GeometryPipelineStatus";
import type { ProductWorkspaceProps } from "../../studio/types";
import { BinTopView } from "./BinTopView";

type BinViewMode = "3d" | "top";

const DEFAULT_BIN_ID = "bin-1";

function createInitialSession(): DocumentSession {
  const doc = createEmptyDocument({ title: "Bin" });
  return new DocumentSession({
    ...doc,
    features: [
      buildBinShellFeature({
        id: DEFAULT_BIN_ID,
        unitsX: 2,
        unitsY: 1,
        heightUnits: 6,
        wallThicknessMm: DEFAULT_BIN_WALL_THICKNESS_MM,
        interiorWallThicknessMm: DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
        compartmentsX: 1,
        compartmentsY: 1,
        binStyle: "normal",
        lipDesign: "default",
        magnets: false,
        screws: false,
        labelSlot: false,
        labelStyle: "tape12",
        labelLengthMm: 0,
        frontSide: "south",
      }),
    ],
  });
}

export function BinWorkspace({
  lengthUnit,
  onChromeChange,
  active,
}: ProductWorkspaceProps) {
  const session = useMemo(() => createInitialSession(), []);
  const kernel = useMemo(() => createStudioGeometryKernel(), []);
  const skipDebounce = useRef(true);
  const [doc, setDoc] = useState(session.Document);
  const [selectedBinId, setSelectedBinId] = useState(DEFAULT_BIN_ID);
  const [viewMode, setViewMode] = useState<BinViewMode>("3d");
  const [binColor, setBinColor] = useState(DEFAULT_BIN_COLOR);

  const bins = binShellFeatures(doc);
  const selected =
    bins.find((b) => b.id === selectedBinId) ?? bins[0] ?? null;

  const [unitsX, setUnitsX] = useState(2);
  const [unitsY, setUnitsY] = useState(1);
  const [heightUnits, setHeightUnits] = useState(6);
  const [wallThicknessMm, setWallThicknessMm] = useState<number>(
    DEFAULT_BIN_WALL_THICKNESS_MM,
  );
  const [interiorWallThicknessMm, setInteriorWallThicknessMm] = useState<number>(
    DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
  );
  const [compartmentsX, setCompartmentsX] = useState(1);
  const [compartmentsY, setCompartmentsY] = useState(1);
  const [binStyle, setBinStyle] = useState<BinStyle>("normal");
  const [lipDesign, setLipDesign] = useState<LipDesign>("default");
  const [magnets, setMagnets] = useState(false);
  const [labelSlot, setLabelSlot] = useState(false);
  const [labelStyle, setLabelStyle] = useState<BinLabelStyle>("tape12");
  const [labelLengthCustom, setLabelLengthCustom] = useState(false);
  const [labelLengthMm, setLabelLengthMm] = useState(40);
  const [frontSide, setFrontSide] = useState<BinFrontSide>("south");

  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [busy, setBusy] = useState(true);
  const meshBusyRef = useRef(true);
  const [error, setError] = useState<string | null>(null);
  const [exportUi, setExportUi] = useState<ExportUiState | null>(null);
  const exportingRef = useRef(false);
  const [solidProgress, setSolidProgress] = useState<SolidProgress>({
    phase: "waiting",
    label: "Waiting for mesh",
    fraction: 0,
  });
  const solidJobRef = useRef<Promise<EvaluationResult> | null>(null);

  const unit = lengthLabel(lengthUnit);

  // Sync local editors when the selected bin changes.
  useEffect(() => {
    if (!selected) {
      return;
    }
    setUnitsX(selected.unitsX);
    setUnitsY(selected.unitsY);
    setHeightUnits(selected.heightUnits);
    setWallThicknessMm(selected.wallThicknessMm);
    setInteriorWallThicknessMm(
      selected.interiorWallThicknessMm ?? DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
    );
    setCompartmentsX(selected.compartmentsX ?? 1);
    setCompartmentsY(selected.compartmentsY ?? 1);
    setBinStyle(selected.binStyle ?? "normal");
    setLipDesign(selected.lipDesign);
    setMagnets(selected.magnets);
    setLabelSlot(selected.labelSlot);
    setLabelStyle(selected.labelStyle ?? "tape12");
    setLabelLengthCustom((selected.labelLengthMm ?? 0) > 0);
    setLabelLengthMm(
      (selected.labelLengthMm ?? 0) > 0 ? selected.labelLengthMm : 40,
    );
    setFrontSide(selected.frontSide);
    setSelectedBinId(selected.id);
  }, [selected?.id]);

  const clampedWall = clampWallThicknessMm(wallThicknessMm, unitsX, unitsY);
  const clampedInterior = clampInteriorWallThicknessMm(
    interiorWallThicknessMm,
    unitsX,
    unitsY,
    clampedWall,
  );
  const clampedCompX = clampCompartmentCount(compartmentsX);
  const clampedCompY = clampCompartmentCount(compartmentsY);
  const validationError =
    clampedWall !== wallThicknessMm
      ? `Wall thickness limited to ${clampedWall.toFixed(1)} mm so the interior stays open.`
      : clampedInterior !== interiorWallThicknessMm
        ? `Interior wall thickness limited to ${clampedInterior.toFixed(1)} mm.`
        : null;

  const outer = selected
    ? footprintMm(selected.unitsX, selected.unitsY, doc.gridfinity)
    : null;
  const printHeight = selected
    ? heightMm(selected.heightUnits, doc.gridfinity)
    : null;

  const previewMeshes = useMemo(() => {
    return colorInsertMeshes(evaluation?.meshPreview ?? [], {
      binColor,
      insertColor: DEFAULT_INSERT_COLOR,
    });
  }, [evaluation?.meshPreview, binColor]);

  useEffect(() => {
    if (skipDebounce.current) {
      skipDebounce.current = false;
      return;
    }
    if (!selected) {
      return;
    }
    kernel.cancel?.();
    setBusy(true);
    setError(null);
    const handle = window.setTimeout(() => {
      setDoc(
        session.dispatch(
          configureStandaloneBinCommand({
            id: selected.id,
            unitsX: clampUnitCount(unitsX),
            unitsY: clampUnitCount(unitsY),
            heightUnits: clampInsertHeightUnits(heightUnits, 20),
            wallThicknessMm: clampedWall,
            interiorWallThicknessMm: clampedInterior,
            compartmentsX: clampedCompX,
            compartmentsY: clampedCompY,
            binStyle,
            lipDesign,
            magnets,
            labelSlot,
            labelStyle,
            labelLengthMm: labelLengthCustom ? labelLengthMm : 0,
            frontSide,
          }),
        ),
      );
    }, 150);
    return () => window.clearTimeout(handle);
  }, [
    unitsX,
    unitsY,
    heightUnits,
    clampedWall,
    clampedInterior,
    clampedCompX,
    clampedCompY,
    binStyle,
    lipDesign,
    magnets,
    labelSlot,
    labelStyle,
    labelLengthCustom,
    labelLengthMm,
    frontSide,
    selected?.id,
    session,
    kernel,
  ]);

  useEffect(() => {
    let cancelled = false;
    meshBusyRef.current = true;
    setBusy(true);
    setError(null);
    solidJobRef.current = null;
    setSolidProgress({
      phase: "waiting",
      label: "Waiting for mesh",
      fraction: 0,
    });
    void kernel
      .evaluate(doc)
      .then((result) => {
        if (!cancelled) {
          meshBusyRef.current = false;
          setEvaluation(result);
          const fatal = result.diagnostics.find((d) => d.severity === "error");
          if (fatal) {
            setError(fatal.message);
            setBusy(false);
            return;
          }
          setSolidProgress({
            phase: "generating",
            label: "Generating solid…",
            fraction: 0.06,
          });
          setBusy(false);
        }
      })
      .catch((err: unknown) => {
        if (cancelled || isEvaluationCancelled(err)) {
          return;
        }
        setError(err instanceof Error ? err.message : "Evaluation failed");
        meshBusyRef.current = false;
        setBusy(false);
      });
    return () => {
      cancelled = true;
      kernel.cancel?.();
    };
  }, [doc, kernel]);

  useEffect(() => {
    if (busy || meshBusyRef.current || !evaluation) {
      return;
    }
    let cancelled = false;
    const report = (label: string, fraction: number) => {
      if (cancelled) {
        return;
      }
      setSolidProgress({ phase: "generating", label, fraction });
      setExportUi((current) =>
        current && !current.error
          ? { ...current, description: label, fraction }
          : current,
      );
    };
    const job = kernel.withExportParts(evaluation, {
      mesh: true,
      step: true,
      document: doc,
      onProgress: (p) => report(p.label, p.fraction),
    });
    solidJobRef.current = job;
    void job
      .then((result) => {
        if (cancelled) {
          return;
        }
        setEvaluation(result);
        setSolidProgress({
          phase: "ready",
          label: "Solid ready",
          fraction: 1,
        });
      })
      .catch((err: unknown) => {
        if (cancelled || isEvaluationCancelled(err)) {
          return;
        }
        setSolidProgress({
          phase: "error",
          label: err instanceof Error ? err.message : "Solid failed",
          fraction: 0,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [busy, evaluation, doc, kernel]);

  const syncFromDoc = (next: typeof doc) => {
    setDoc(next);
    const nextBins = binShellFeatures(next);
    const current =
      nextBins.find((b) => b.id === selectedBinId) ?? nextBins[0] ?? null;
    if (!current) {
      return;
    }
    setSelectedBinId(current.id);
    setUnitsX(current.unitsX);
    setUnitsY(current.unitsY);
    setHeightUnits(current.heightUnits);
    setWallThicknessMm(current.wallThicknessMm);
    setInteriorWallThicknessMm(
      current.interiorWallThicknessMm ?? DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
    );
    setCompartmentsX(current.compartmentsX ?? 1);
    setCompartmentsY(current.compartmentsY ?? 1);
    setBinStyle(current.binStyle ?? "normal");
    setLipDesign(current.lipDesign);
    setMagnets(current.magnets);
    setLabelSlot(current.labelSlot);
    setLabelStyle(current.labelStyle ?? "tape12");
    setLabelLengthCustom((current.labelLengthMm ?? 0) > 0);
    setLabelLengthMm(
      (current.labelLengthMm ?? 0) > 0 ? current.labelLengthMm : 40,
    );
    setFrontSide(current.frontSide);
  };

  const undo = () => {
    const next = session.undo();
    skipDebounce.current = true;
    syncFromDoc(next);
  };

  const download = async (format: "stl" | "step") => {
    if (exportingRef.current || !selected) {
      return;
    }
    exportingRef.current = true;
    setExportUi(createExportUi("bin", format));
    await waitForPaint();
    try {
      let result = evaluation;
      if (!result || solidProgress.phase !== "ready") {
        result = await (solidJobRef.current ??
          kernel.withExportParts(evaluation ?? (await kernel.evaluate(doc)), {
            mesh: true,
            step: true,
            document: doc,
            onProgress: (p) =>
              setExportUi((current) =>
                current
                  ? { ...current, description: p.label, fraction: p.fraction }
                  : current,
              ),
          }));
        setEvaluation(result);
      }
      const file = await exportModel(result!, format, {
        filename: binExportFilename(
          selected.unitsX,
          selected.unitsY,
          selected.heightUnits,
          format,
        ),
      });
      setExportUi((current) =>
        current
          ? { ...current, description: "Download ready", fraction: 1 }
          : current,
      );
      await holdCompletedExport();
      triggerBrowserDownload(file);
      setExportUi(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Export failed";
      setExportUi((current) =>
        current
          ? { ...current, error: message }
          : { ...createExportUi("bin", format), error: message },
      );
    } finally {
      exportingRef.current = false;
    }
  };

  useEffect(() => {
    if (!active) {
      return;
    }
    onChromeChange({
      canUndo: session.CanUndo,
      canExport: !busy && !error && Boolean(evaluation?.meshPreview.length),
      onUndo: undo,
      onExport: (format) => {
        void download(format);
      },
      tabs: (
        <div className="mode-switch" role="tablist" aria-label="Bin view">
          <button
            type="button"
            role="tab"
            className={viewMode === "3d" ? "active" : undefined}
            aria-selected={viewMode === "3d"}
            onClick={() => setViewMode("3d")}
          >
            3D
          </button>
          <button
            type="button"
            role="tab"
            className={viewMode === "top" ? "active" : undefined}
            aria-selected={viewMode === "top"}
            onClick={() => setViewMode("top")}
          >
            Top
          </button>
        </div>
      ),
    });
  }, [
    active,
    busy,
    error,
    evaluation,
    onChromeChange,
    session.CanUndo,
    selectedBinId,
    viewMode,
  ]);

  const addBin = () => {
    const id = `bin-${Date.now().toString(36)}`;
    const next = session.dispatch(
      addBinShellCommand({
        id,
        unitsX: 1,
        unitsY: 1,
        heightUnits: 6,
      }),
    );
    setDoc(next);
    setSelectedBinId(id);
    skipDebounce.current = true;
  };

  const removeSelectedBin = () => {
    if (!selected || bins.length <= 1) {
      return;
    }
    const next = session.dispatch(removeBinShellCommand(selected.id));
    setDoc(next);
    const remaining = binShellFeatures(next);
    setSelectedBinId(remaining[0]?.id ?? DEFAULT_BIN_ID);
    skipDebounce.current = true;
  };

  const setLengthFromDisplay = (
    displayValue: number,
    setMm: (mm: number) => void,
  ) => {
    setMm(displayToMm(displayValue, lengthUnit));
  };

  return (
    <>
      <div className="workspace">
        <aside className="dock">
          <section>
            <h2>Bins</h2>
            <div className="bin-list">
              {bins.map((bin) => (
                <button
                  key={bin.id}
                  type="button"
                  className={`bin-list-item${bin.id === selected?.id ? " is-selected" : ""}`}
                  onClick={() => {
                    setSelectedBinId(bin.id);
                    skipDebounce.current = true;
                  }}
                >
                  {bin.unitsX}×{bin.unitsY}×{bin.heightUnits}
                </button>
              ))}
            </div>
            <div className="bin-list-actions">
              <button type="button" onClick={addBin}>
                Add bin
              </button>
              <button
                type="button"
                onClick={removeSelectedBin}
                disabled={bins.length <= 1}
              >
                Remove
              </button>
            </div>
          </section>

          <section>
            <h2>Size</h2>
            <label className="field">
              <span>Width (units)</span>
              <input
                type="number"
                min={1}
                max={50}
                step={1}
                value={unitsX}
                onChange={(e) => setUnitsX(Number(e.target.value))}
              />
            </label>
            <label className="field">
              <span>Depth (units)</span>
              <input
                type="number"
                min={1}
                max={50}
                step={1}
                value={unitsY}
                onChange={(e) => setUnitsY(Number(e.target.value))}
              />
            </label>
            <label className="field">
              <span>Height (units)</span>
              <input
                type="number"
                min={1}
                max={20}
                step={1}
                value={heightUnits}
                onChange={(e) => setHeightUnits(Number(e.target.value))}
              />
            </label>
            {outer && printHeight ? (
              <p className="field-hint">
                {mmToDisplay(outer.widthMm, lengthUnit).toFixed(
                  lengthUnit === "in" ? 3 : 1,
                )}{" "}
                ×{" "}
                {mmToDisplay(outer.depthMm, lengthUnit).toFixed(
                  lengthUnit === "in" ? 3 : 1,
                )}{" "}
                ×{" "}
                {mmToDisplay(printHeight, lengthUnit).toFixed(
                  lengthUnit === "in" ? 3 : 1,
                )}{" "}
                {unit}
              </p>
            ) : null}
          </section>

          <section>
            <h2>Shell</h2>
            <label className="field">
              <span>Style</span>
              <span className="field-shell">
                <select
                  value={binStyle}
                  onChange={(e) => setBinStyle(e.target.value as BinStyle)}
                >
                  {BIN_STYLES.map((style) => (
                    <option key={style} value={style}>
                      {style === "lightweight" ? "Lightweight" : "Normal"}
                    </option>
                  ))}
                </select>
              </span>
            </label>
            <label className="field">
              <span>Wall thickness</span>
              <span className="field-shell">
                <input
                  type="number"
                  min={lengthBound(0.8, lengthUnit)}
                  max={lengthBound(20, lengthUnit)}
                  step={lengthStep(lengthUnit, 0.1)}
                  value={mmToDisplay(wallThicknessMm, lengthUnit)}
                  onChange={(e) =>
                    setLengthFromDisplay(Number(e.target.value), setWallThicknessMm)
                  }
                />
                <span className="field-suffix">{unit}</span>
              </span>
            </label>
            <label className="field">
              <span>Interior wall</span>
              <span className="field-shell">
                <input
                  type="number"
                  min={lengthBound(0.8, lengthUnit)}
                  max={lengthBound(20, lengthUnit)}
                  step={lengthStep(lengthUnit, 0.1)}
                  value={mmToDisplay(interiorWallThicknessMm, lengthUnit)}
                  onChange={(e) =>
                    setLengthFromDisplay(
                      Number(e.target.value),
                      setInteriorWallThicknessMm,
                    )
                  }
                />
                <span className="field-suffix">{unit}</span>
              </span>
            </label>
            <label className="field">
              <span>Stacking lip</span>
              <span className="field-shell">
                <select
                  value={lipDesign}
                  onChange={(e) => setLipDesign(e.target.value as LipDesign)}
                >
                  {LIP_DESIGNS.map((design) => (
                    <option key={design} value={design}>
                      {design === "default" ? "Default" : "None"}
                    </option>
                  ))}
                </select>
              </span>
            </label>
          </section>

          <section>
            <h2>Dividers</h2>
            <label className="field">
              <span>Compartments X</span>
              <input
                type="number"
                min={1}
                max={12}
                step={1}
                value={compartmentsX}
                onChange={(e) => setCompartmentsX(Number(e.target.value))}
              />
            </label>
            <label className="field">
              <span>Compartments Y</span>
              <input
                type="number"
                min={1}
                max={12}
                step={1}
                value={compartmentsY}
                onChange={(e) => setCompartmentsY(Number(e.target.value))}
              />
            </label>
            <p className="field-hint">
              {clampedCompX}×{clampedCompY} compartments
              {clampedCompX * clampedCompY > 1
                ? ` · ${clampedInterior.toFixed(1)} ${unit} divider walls`
                : " · no dividers"}
            </p>
          </section>

          <section>
            <h2>Features</h2>
            <label className="field toggle">
              <span className="toggle-control">
                <input
                  type="checkbox"
                  checked={magnets}
                  onChange={(e) => setMagnets(e.target.checked)}
                />
                <span className="toggle-track" aria-hidden="true" />
              </span>
              <span>Magnet holes</span>
            </label>
            <label className="field toggle">
              <span className="toggle-control">
                <input
                  type="checkbox"
                  checked={labelSlot}
                  onChange={(e) => setLabelSlot(e.target.checked)}
                />
                <span className="toggle-track" aria-hidden="true" />
              </span>
              <span>Labels</span>
            </label>
            {labelSlot ? (
              <>
                <label className="field">
                  <span>Label edge</span>
                  <span className="field-shell">
                    <select
                      value={frontSide}
                      onChange={(e) =>
                        setFrontSide(e.target.value as BinFrontSide)
                      }
                    >
                      {BIN_FRONT_SIDES.map((side) => (
                        <option key={side} value={side}>
                          {side.charAt(0).toUpperCase() + side.slice(1)}
                        </option>
                      ))}
                    </select>
                  </span>
                </label>
                <label className="field">
                  <span>Label style</span>
                  <span className="field-shell">
                    <select
                      value={labelStyle}
                      onChange={(e) =>
                        setLabelStyle(e.target.value as BinLabelStyle)
                      }
                    >
                      {BIN_LABEL_STYLES.map((style) => (
                        <option key={style} value={style}>
                          {style === "tape12"
                            ? "12 mm label"
                            : "3D printed label"}
                        </option>
                      ))}
                    </select>
                  </span>
                </label>
                <label className="field">
                  <span>Label length</span>
                  <span className="field-shell">
                    <select
                      value={labelLengthCustom ? "custom" : "full"}
                      onChange={(e) =>
                        setLabelLengthCustom(e.target.value === "custom")
                      }
                    >
                      <option value="full">Full side</option>
                      <option value="custom">Custom</option>
                    </select>
                  </span>
                </label>
                {labelLengthCustom ? (
                  <label className="field">
                    <span>Length ({unit})</span>
                    <input
                      type="number"
                      min={8}
                      step={1}
                      value={Number(
                        mmToDisplay(labelLengthMm, lengthUnit).toFixed(1),
                      )}
                      onChange={(e) =>
                        setLabelLengthMm(
                          displayToMm(Number(e.target.value), lengthUnit),
                        )
                      }
                    />
                  </label>
                ) : null}
              </>
            ) : null}
            <label className="field color-field">
              <span>Bin color</span>
              <input
                type="color"
                value={binColor}
                aria-label="Bin color"
                onChange={(e) => setBinColor(e.target.value)}
              />
            </label>
          </section>

          {validationError ? (
            <p className="error" role="status">
              {validationError}
            </p>
          ) : null}
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
          <section className="dock-status">
            <GeometryPipelineStatus
              mesh={meshPipelineStatus(busy)}
              solid={solidPipelineStatus(busy, solidProgress)}
            />
          </section>
        </aside>

        <main className="stage">
          {viewMode === "top" && selected ? (
            <BinTopView
              unitsX={selected.unitsX}
              unitsY={selected.unitsY}
              profile={doc.gridfinity}
              wallThicknessMm={selected.wallThicknessMm}
              interiorWallThicknessMm={selected.interiorWallThicknessMm}
              compartmentsX={selected.compartmentsX}
              compartmentsY={selected.compartmentsY}
              magnets={selected.magnets}
              labelSlot={selected.labelSlot}
              labelStyle={selected.labelStyle ?? "tape12"}
              labelLengthMm={selected.labelLengthMm ?? 0}
              frontSide={selected.frontSide}
            />
          ) : (
            <BaseplateViewport
              meshes={previewMeshes}
              generating={busy && !evaluation?.meshPreview.length}
            />
          )}
        </main>
      </div>
      <ExportDialog
        open={exportUi !== null}
        title={exportUi ? exportDialogTitle(exportUi.format) : ""}
        description={exportUi?.description ?? ""}
        fraction={exportUi?.fraction ?? 0}
        error={exportUi?.error}
        onDismiss={
          exportUi?.error ? () => setExportUi(null) : undefined
        }
      />
    </>
  );
}
