import { useEffect, useMemo, useRef, useState } from "react";
import {
  DocumentSession,
  configureBaseplateCommand,
} from "@gridfinity-studio/app-core";
import { createEmptyDocument, DEFAULT_GRIDFINITY_PROFILE } from "@gridfinity-studio/document";
import {
  DEFAULT_BUILD_PLATE_MM,
  DRAWER_EDGE_CLEARANCE_MM,
  baseplateOuterSizeMm,
  buildBaseplateFeature,
  clampBuildPlateMm,
  clampGridSizeMm,
  clampUnitCount,
  spacersFromBias,
  splitBaseplatePlan,
  unitsFromDrawerMm,
} from "@gridfinity-studio/gridfinity";
import {
  baseplateExportFilename,
  exportModel,
} from "@gridfinity-studio/exporters";
import {
  isEvaluationCancelled,
  type EvaluationResult,
} from "@gridfinity-studio/geometry";
import { createStudioGeometryKernel } from "../../geometry/createKernel";
import { BaseplateViewport } from "../../geometry/BaseplateViewport";
import { DEFAULT_BASEPLATE_COLOR } from "../../geometry/meshColors";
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

type PlateStyle = "ultralightweight" | "lightweight" | "magnets" | "screws";

function plateStyleFromFlags(
  magnets: boolean,
  screws: boolean,
  ultralight: boolean,
): PlateStyle {
  if (magnets) {
    return "magnets";
  }
  if (screws) {
    return "screws";
  }
  if (ultralight) {
    return "ultralightweight";
  }
  return "lightweight";
}

function flagsFromPlateStyle(style: PlateStyle): {
  magnets: boolean;
  screws: boolean;
  ultralight: boolean;
} {
  return {
    magnets: style === "magnets",
    screws: style === "screws",
    ultralight: style === "ultralightweight",
  };
}

function createInitialSession(): DocumentSession {
  const doc = createEmptyDocument({ title: "Baseplate" });
  return new DocumentSession({
    ...doc,
    features: [
      buildBaseplateFeature({
        unitsX: 3,
        unitsY: 2,
        magnets: false,
        splitToBuildPlate: false,
        buildPlateWidthMm: DEFAULT_BUILD_PLATE_MM,
        buildPlateDepthMm: DEFAULT_BUILD_PLATE_MM,
        id: "baseplate",
      }),
    ],
  });
}

export function BaseplateWorkspace({
  lengthUnit,
  onChromeChange,
  active,
}: ProductWorkspaceProps) {
  const session = useMemo(() => createInitialSession(), []);
  const kernel = useMemo(() => createStudioGeometryKernel(), []);
  const skipDebounce = useRef(true);
  const [doc, setDoc] = useState(session.Document);
  const [customGridSize, setCustomGridSize] = useState(false);
  const [gridSize, setGridSize] = useState(DEFAULT_GRIDFINITY_PROFILE.gridSizeMm);
  const [columns, setColumns] = useState(3);
  const [rows, setRows] = useState(2);
  const [sizeByDrawer, setSizeByDrawer] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState(126);
  const [drawerDepth, setDrawerDepth] = useState(84);
  const [widthSpacers, setWidthSpacers] = useState(false);
  const [depthSpacers, setDepthSpacers] = useState(false);
  const [plateStyle, setPlateStyle] = useState<PlateStyle>("lightweight");
  const [plateColor, setPlateColor] = useState(DEFAULT_BASEPLATE_COLOR);
  const [interconnects, setInterconnects] = useState(false);
  const [splitToBuildPlate, setSplitToBuildPlate] = useState(false);
  const [buildPlateWidth, setBuildPlateWidth] = useState(DEFAULT_BUILD_PLATE_MM);
  const [buildPlateDepth, setBuildPlateDepth] = useState(DEFAULT_BUILD_PLATE_MM);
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

  const previewMeshes = useMemo(
    () =>
      (evaluation?.meshPreview ?? []).map((mesh) => ({
        ...mesh,
        color: plateColor,
      })),
    [evaluation?.meshPreview, plateColor],
  );

  const drawerFit = useMemo(
    () =>
      unitsFromDrawerMm(
        drawerWidth,
        drawerDepth,
        clampGridSizeMm(gridSize),
      ),
    [drawerWidth, drawerDepth, gridSize],
  );

  const edgeSpacers = useMemo(() => {
    if (!sizeByDrawer) {
      return { westMm: 0, eastMm: 0, southMm: 0, northMm: 0 };
    }
    const x = widthSpacers
      ? spacersFromBias(drawerFit.spacerBudgetWidthMm, 0.5)
      : { startMm: 0, endMm: 0 };
    const y = depthSpacers
      ? spacersFromBias(drawerFit.spacerBudgetDepthMm, 0.5)
      : { startMm: 0, endMm: 0 };
    return {
      westMm: x.startMm,
      eastMm: x.endMm,
      southMm: y.startMm,
      northMm: y.endMm,
    };
  }, [
    sizeByDrawer,
    widthSpacers,
    depthSpacers,
    drawerFit.spacerBudgetWidthMm,
    drawerFit.spacerBudgetDepthMm,
  ]);

  const plate = doc.features.find((f) => f.kind === "baseplate");
  const plan =
    plate && plate.kind === "baseplate"
      ? splitBaseplatePlan({
          unitsX: plate.unitsX,
          unitsY: plate.unitsY,
          buildPlateWidthMm: plate.buildPlateWidthMm,
          buildPlateDepthMm: plate.buildPlateDepthMm,
          splitToBuildPlate: plate.splitToBuildPlate,
          profile: doc.gridfinity,
        })
      : null;

  const outer = plate
    ? baseplateOuterSizeMm(plate.unitsX, plate.unitsY, doc.gridfinity, {
        westMm: plate.spacerWestMm,
        eastMm: plate.spacerEastMm,
        southMm: plate.spacerSouthMm,
        northMm: plate.spacerNorthMm,
      }, {
        magnets: plate.magnets,
        screws: plate.screws,
      })
    : null;

  useEffect(() => {
    if (!sizeByDrawer) {
      return;
    }
    setColumns(drawerFit.unitsX);
    setRows(drawerFit.unitsY);
  }, [sizeByDrawer, drawerFit.unitsX, drawerFit.unitsY]);

  useEffect(() => {
    if (skipDebounce.current) {
      skipDebounce.current = false;
      return;
    }
    kernel.cancel?.();
    setBusy(true);
    setError(null);
    const handle = window.setTimeout(() => {
      const { magnets, screws, ultralight } = flagsFromPlateStyle(plateStyle);
      setDoc(
        session.dispatch(
          configureBaseplateCommand({
            gridSizeMm: clampGridSizeMm(gridSize),
            unitsX: clampUnitCount(columns),
            unitsY: clampUnitCount(rows),
            magnets,
            screws,
            ultralight,
            interconnects,
            splitToBuildPlate,
            buildPlateWidthMm: clampBuildPlateMm(buildPlateWidth),
                            buildPlateDepthMm: clampBuildPlateMm(buildPlateDepth),
            spacerWestMm: edgeSpacers.westMm,
            spacerEastMm: edgeSpacers.eastMm,
            spacerSouthMm: edgeSpacers.southMm,
            spacerNorthMm: edgeSpacers.northMm,
          }),
        ),
      );
    }, 150);
    return () => window.clearTimeout(handle);
  }, [
    gridSize,
    columns,
    rows,
    plateStyle,
    interconnects,
    splitToBuildPlate,
    buildPlateWidth,
    buildPlateDepth,
    edgeSpacers.westMm,
    edgeSpacers.eastMm,
    edgeSpacers.southMm,
    edgeSpacers.northMm,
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
    if (!solidJobRef.current) {
      setSolidProgress({
        phase: "generating",
        label: "Generating solid…",
        fraction: 0.06,
      });
      solidJobRef.current = kernel.withExportParts(evaluation, {
        document: doc,
        mesh: true,
        step: true,
        onProgress: (progress) => {
          report(progress.label, progress.fraction);
        },
      });
    }
    void solidJobRef.current
      .then((result) => {
        if (cancelled) {
          return;
        }
        // Swap the fast preview mesh for the OpenCascade tessellation.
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
  }, [busy, doc, evaluation, kernel]);

  const syncFromDoc = (next: typeof doc) => {
    setDoc(next);
    setGridSize(next.gridfinity.gridSizeMm);
    setCustomGridSize(
      next.gridfinity.gridSizeMm !== DEFAULT_GRIDFINITY_PROFILE.gridSizeMm,
    );
    const base = next.features.find((f) => f.kind === "baseplate");
    if (base?.kind === "baseplate") {
      setColumns(base.unitsX);
      setRows(base.unitsY);
      setPlateStyle(
        plateStyleFromFlags(
          base.magnets,
          base.screws,
          base.ultralight === true,
        ),
      );
      setInterconnects(base.interconnects === true);
      setSplitToBuildPlate(base.splitToBuildPlate);
      setBuildPlateWidth(base.buildPlateWidthMm);
      setBuildPlateDepth(base.buildPlateDepthMm);
      setWidthSpacers(base.spacerWestMm + base.spacerEastMm > 0);
      setDepthSpacers(base.spacerSouthMm + base.spacerNorthMm > 0);
      if (sizeByDrawer) {
        setDrawerWidth(base.unitsX * next.gridfinity.gridSizeMm);
        setDrawerDepth(base.unitsY * next.gridfinity.gridSizeMm);
      }
    }
  };

  const undo = () => {
    const next = session.undo();
    skipDebounce.current = true;
    syncFromDoc(next);
  };

  const redo = () => {
    const next = session.redo();
    skipDebounce.current = true;
    syncFromDoc(next);
  };

  const download = async (format: "stl" | "step") => {
    if (!evaluation || !plate || plate.kind !== "baseplate" || exportingRef.current) {
      return;
    }
    exportingRef.current = true;
    setExportUi(createExportUi("baseplate", format));
    await waitForPaint();
    try {
      const ready = await (solidJobRef.current ??
        kernel.withExportParts(evaluation, {
          document: doc,
          mesh: format === "stl",
          step: format === "step",
          onProgress: (progress) => {
            setSolidProgress({
              phase: "generating",
              label: progress.label,
              fraction: progress.fraction,
            });
            setExportUi((current) =>
              current
                ? {
                    ...current,
                    description: progress.label,
                    fraction: progress.fraction,
                  }
                : current,
            );
          },
        }));
      setExportUi((current) =>
        current
          ? { ...current, description: "Writing the file…", fraction: 0.96 }
          : current,
      );
      const multi = ready.meshPreview.length > 1;
      const file = await exportModel(ready, format, {
        filename: baseplateExportFilename(
          plate.unitsX,
          plate.unitsY,
          doc.gridfinity.gridSizeMm,
          multi,
          format,
        ),
        splitZip: multi,
      });
      setExportUi((current) =>
        current
          ? { ...current, description: "Starting download…", fraction: 1 }
          : current,
      );
      triggerBrowserDownload(file);
      await holdCompletedExport();
      setExportUi(null);
      exportingRef.current = false;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Export failed";
      setExportUi((current) =>
        current
          ? { ...current, error: message }
          : { ...createExportUi("baseplate", format), error: message },
      );
    }
  };

  const dismissExport = () => {
    exportingRef.current = false;
    setExportUi(null);
  };

  useEffect(() => {
    if (!active) {
      return;
    }
    onChromeChange({
      canUndo: session.CanUndo,
      canRedo: session.CanRedo,
      canExport: Boolean(evaluation?.meshPreview.length) && !exportUi,
      onUndo: undo,
      onRedo: redo,
      onExport: download,
    });
  }, [active, doc, evaluation, exportUi, onChromeChange, session.CanUndo, session.CanRedo]);

  const toggleSizeByDrawer = (enabled: boolean) => {
    if (enabled) {
      setDrawerWidth(columns * clampGridSizeMm(gridSize));
      setDrawerDepth(rows * clampGridSizeMm(gridSize));
      setWidthSpacers(false);
      setDepthSpacers(false);
    }
    setSizeByDrawer(enabled);
  };

  const formatMm = (mm: number) => {
    const fixed = lengthUnit === "in" ? 3 : 1;
    return `${mmToDisplay(mm, lengthUnit).toFixed(fixed)} ${unit}`;
  };

  const setLengthFromDisplay = (
    displayValue: number,
    setMm: (mm: number) => void,
  ) => {
    setMm(displayToMm(displayValue, lengthUnit));
  };

  const formatPair = (aMm: number, bMm: number, digits = 1) => {
    const a = mmToDisplay(aMm, lengthUnit);
    const b = mmToDisplay(bMm, lengthUnit);
    const fixed = lengthUnit === "in" ? 3 : digits;
    return `${a.toFixed(fixed)} × ${b.toFixed(fixed)} ${unit}`;
  };

  const formatTriple = (wMm: number, dMm: number, hMm: number) => {
    const fixed = lengthUnit === "in" ? 3 : 1;
    return `${mmToDisplay(wMm, lengthUnit).toFixed(fixed)} × ${mmToDisplay(dMm, lengthUnit).toFixed(fixed)} × ${mmToDisplay(hMm, lengthUnit).toFixed(fixed)} ${unit}`;
  };

  return (
    <>
    <div className="workspace">
      <aside className="dock">
        <label className="field">
          <span>Style</span>
          <span className="field-shell">
            <select
              value={plateStyle}
              onChange={(e) => setPlateStyle(e.target.value as PlateStyle)}
            >
              <option value="ultralightweight">Ultralightweight</option>
              <option value="lightweight">Lightweight</option>
              <option value="magnets">Magnets</option>
              <option value="screws">Screw holes</option>
            </select>
          </span>
        </label>
        <label className="field color-field">
          <span>Plate color</span>
          <input
            type="color"
            value={plateColor}
            aria-label="Plate color"
            onChange={(e) => setPlateColor(e.target.value)}
          />
        </label>
        <section>
          <h2>Grid</h2>
          <label className="field toggle">
            <span className="toggle-control">
              <input
                type="checkbox"
                checked={sizeByDrawer}
                onChange={(e) => toggleSizeByDrawer(e.target.checked)}
              />
              <span className="toggle-track" aria-hidden="true" />
            </span>
            <span>Size by drawer</span>
          </label>
          {sizeByDrawer ? (
            <>
              <label className="field">
                <span>Drawer width</span>
                <span className="field-shell">
                  <input
                    type="number"
                    min={lengthBound(10, lengthUnit)}
                    max={lengthBound(2000, lengthUnit)}
                    step={lengthStep(lengthUnit, 1)}
                    value={mmToDisplay(drawerWidth, lengthUnit)}
                    onChange={(e) =>
                      setLengthFromDisplay(
                        Number(e.target.value),
                        setDrawerWidth,
                      )
                    }
                  />
                  <span className="field-suffix">{unit}</span>
                </span>
              </label>
              <label className="field">
                <span>Drawer depth</span>
                <span className="field-shell">
                  <input
                    type="number"
                    min={lengthBound(10, lengthUnit)}
                    max={lengthBound(2000, lengthUnit)}
                    step={lengthStep(lengthUnit, 1)}
                    value={mmToDisplay(drawerDepth, lengthUnit)}
                    onChange={(e) =>
                      setLengthFromDisplay(
                        Number(e.target.value),
                        setDrawerDepth,
                      )
                    }
                  />
                  <span className="field-suffix">{unit}</span>
                </span>
              </label>
              <label
                className={`field toggle${drawerFit.spacerBudgetWidthMm <= 0 ? " is-disabled" : ""}`}
              >
                <span className="toggle-control">
                  <input
                    type="checkbox"
                    checked={
                      widthSpacers && drawerFit.spacerBudgetWidthMm > 0
                    }
                    disabled={drawerFit.spacerBudgetWidthMm <= 0}
                    onChange={(e) => setWidthSpacers(e.target.checked)}
                  />
                  <span className="toggle-track" aria-hidden="true" />
                </span>
                <span>Width spacers</span>
              </label>
              <label
                className={`field toggle${drawerFit.spacerBudgetDepthMm <= 0 ? " is-disabled" : ""}`}
              >
                <span className="toggle-control">
                  <input
                    type="checkbox"
                    checked={
                      depthSpacers && drawerFit.spacerBudgetDepthMm > 0
                    }
                    disabled={drawerFit.spacerBudgetDepthMm <= 0}
                    onChange={(e) => setDepthSpacers(e.target.checked)}
                  />
                  <span className="toggle-track" aria-hidden="true" />
                </span>
                <span>Depth spacers</span>
              </label>
            </>
          ) : null}
          <label className="field">
            <span>Columns</span>
            <input
              type="number"
              min={1}
              max={50}
              step={1}
              value={columns}
              readOnly={sizeByDrawer}
              disabled={sizeByDrawer}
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
              readOnly={sizeByDrawer}
              disabled={sizeByDrawer}
              onChange={(e) => setRows(Number(e.target.value))}
            />
          </label>
        </section>

        <section>
          <h2>Advanced Options</h2>
          <label className="field toggle">
            <span className="toggle-control">
              <input
                type="checkbox"
                checked={splitToBuildPlate}
                onChange={(e) => setSplitToBuildPlate(e.target.checked)}
              />
              <span className="toggle-track" aria-hidden="true" />
            </span>
            <span>Split to build plate</span>
          </label>
          {splitToBuildPlate ? (
            <>
              <label className="field">
                <span>Width</span>
                <span className="field-shell">
                  <input
                    type="number"
                    min={lengthBound(40, lengthUnit)}
                    max={lengthBound(600, lengthUnit)}
                    step={lengthStep(lengthUnit, 1)}
                    value={mmToDisplay(buildPlateWidth, lengthUnit)}
                    onChange={(e) =>
                      setLengthFromDisplay(
                        Number(e.target.value),
                        setBuildPlateWidth,
                      )
                    }
                  />
                  <span className="field-suffix">{unit}</span>
                </span>
              </label>
              <label className="field">
                <span>Depth</span>
                <span className="field-shell">
                  <input
                    type="number"
                    min={lengthBound(40, lengthUnit)}
                    max={lengthBound(600, lengthUnit)}
                    step={lengthStep(lengthUnit, 1)}
                    value={mmToDisplay(buildPlateDepth, lengthUnit)}
                    onChange={(e) =>
                      setLengthFromDisplay(
                        Number(e.target.value),
                        setBuildPlateDepth,
                      )
                    }
                  />
                  <span className="field-suffix">{unit}</span>
                </span>
              </label>
            </>
          ) : null}
          <label className="field toggle">
            <span className="toggle-control">
              <input
                type="checkbox"
                checked={interconnects}
                onChange={(e) => setInterconnects(e.target.checked)}
              />
              <span className="toggle-track" aria-hidden="true" />
            </span>
            <span>Interconnects</span>
          </label>
          <label className="field toggle">
            <span className="toggle-control">
              <input
                type="checkbox"
                checked={customGridSize}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  setCustomGridSize(enabled);
                  if (!enabled) {
                    setGridSize(DEFAULT_GRIDFINITY_PROFILE.gridSizeMm);
                  }
                }}
              />
              <span className="toggle-track" aria-hidden="true" />
            </span>
            <span>Custom grid size</span>
          </label>
          {customGridSize ? (
            <label className="field">
              <span>Grid size</span>
              <span className="field-shell">
                <input
                  type="number"
                  min={lengthBound(10, lengthUnit)}
                  max={lengthBound(100, lengthUnit)}
                  step={lengthStep(lengthUnit, 0.5)}
                  value={mmToDisplay(gridSize, lengthUnit)}
                  onChange={(e) =>
                    setLengthFromDisplay(Number(e.target.value), setGridSize)
                  }
                />
                <span className="field-suffix">{unit}</span>
              </span>
            </label>
          ) : null}
        </section>

        <section className="dock-status">
          <h2>Dimensions</h2>
          {outer ? (
            <p>Plate {formatTriple(outer.widthMm, outer.depthMm, outer.heightMm)}</p>
          ) : (
            <p>No baseplate yet</p>
          )}
          {sizeByDrawer ? (
            <p>
              {formatMm(DRAWER_EDGE_CLEARANCE_MM)} clearance each side
              {widthSpacers || depthSpacers
                ? ` · spacers ${formatPair(
                    widthSpacers ? drawerFit.spacerBudgetWidthMm : 0,
                    depthSpacers ? drawerFit.spacerBudgetDepthMm : 0,
                  )}`
                : drawerFit.spacerBudgetWidthMm > 0 ||
                    drawerFit.spacerBudgetDepthMm > 0
                  ? ` · spacer budget ${formatPair(drawerFit.spacerBudgetWidthMm, drawerFit.spacerBudgetDepthMm)} unused`
                  : ""}
            </p>
          ) : null}
          {plan && splitToBuildPlate ? (
            <p>
              {plan.segments.length} segment
              {plan.segments.length === 1 ? "" : "s"}
              {" · "}
              max {plan.maxCellsX}×{plan.maxCellsY} per bed
            </p>
          ) : null}
          <GeometryPipelineStatus
            mesh={meshPipelineStatus(busy)}
            solid={solidPipelineStatus(busy, solidProgress)}
          />
          {evaluation?.diagnostics[0] ? (
            <p className="hint">{evaluation.diagnostics[0].message}</p>
          ) : null}
          {error ? <p className="error">{error}</p> : null}
        </section>
      </aside>

      <main className="stage">
        <BaseplateViewport
          meshes={previewMeshes}
          generating={busy && !evaluation?.meshPreview.length}
        />
      </main>
    </div>
      {exportUi ? (
        <ExportDialog
          open
          title={exportDialogTitle(exportUi.format)}
          description={exportUi.description}
          fraction={exportUi.fraction}
          error={exportUi.error}
          onDismiss={dismissExport}
        />
      ) : null}
    </>
  );
}
