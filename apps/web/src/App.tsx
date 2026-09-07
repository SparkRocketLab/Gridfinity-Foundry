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
import type { EvaluationResult } from "@gridfinity-studio/geometry";
import { createStudioGeometryKernel } from "./geometry/createKernel";
import { BaseplateViewport } from "./geometry/BaseplateViewport";
import {
  type LengthUnit,
  displayToMm,
  lengthBound,
  lengthLabel,
  lengthStep,
  mmToDisplay,
} from "./units";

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

export function App() {
  const session = useMemo(() => createInitialSession(), []);
  const kernel = useMemo(() => createStudioGeometryKernel(), []);
  const skipDebounce = useRef(true);
  const [doc, setDoc] = useState(session.Document);
  const [lengthUnit, setLengthUnit] = useState<LengthUnit>("mm");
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
  const [interconnects, setInterconnects] = useState(false);
  const [splitToBuildPlate, setSplitToBuildPlate] = useState(false);
  const [buildPlateWidth, setBuildPlateWidth] = useState(DEFAULT_BUILD_PLATE_MM);
  const [buildPlateDepth, setBuildPlateDepth] = useState(DEFAULT_BUILD_PLATE_MM);
  const [exportOpen, setExportOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unit = lengthLabel(lengthUnit);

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
  ]);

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

  const download = async (format: "stl" | "step") => {
    if (!evaluation || !plate || plate.kind !== "baseplate") {
      return;
    }
    setExportOpen(false);
    try {
      const multi = evaluation.meshPreview.length > 1;
      const file = await exportModel(evaluation, format, {
        filename: baseplateExportFilename(
          plate.unitsX,
          plate.unitsY,
          doc.gridfinity.gridSizeMm,
          multi,
          format,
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

  useEffect(() => {
    if (!exportOpen) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(event.target as Node)
      ) {
        setExportOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExportOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [exportOpen]);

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
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <h1 className="brand-name">Gridfinity Studio</h1>
          <p className="brand-product">Baseplate</p>
        </div>
        <div className="topbar-actions">
          <div className="unit-toggle" role="group" aria-label="Length units">
            <button
              type="button"
              className={lengthUnit === "mm" ? "active" : undefined}
              aria-pressed={lengthUnit === "mm"}
              onClick={() => setLengthUnit("mm")}
            >
              mm
            </button>
            <button
              type="button"
              className={lengthUnit === "in" ? "active" : undefined}
              aria-pressed={lengthUnit === "in"}
              onClick={() => setLengthUnit("in")}
            >
              in
            </button>
          </div>
          <button type="button" onClick={undo} disabled={!session.CanUndo}>
            Undo
          </button>
          <div className="export-menu" ref={exportMenuRef}>
            <button
              type="button"
              className="primary export-trigger"
              aria-haspopup="menu"
              aria-expanded={exportOpen}
              disabled={!evaluation?.meshPreview.length}
              onClick={() => setExportOpen((open) => !open)}
            >
              Export
              <span className="export-caret" aria-hidden="true" />
            </button>
            {exportOpen ? (
              <div className="export-dropdown" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void download("stl")}
                >
                  STL
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void download("step")}
                >
                  STEP
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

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
            <p className="note" key={busy ? "busy" : "ready"}>
              {busy ? "Updating mesh…" : "Mesh ready"}
              {evaluation?.diagnostics[0]
                ? ` · ${evaluation.diagnostics[0].message}`
                : ""}
            </p>
            {error ? <p className="error">{error}</p> : null}
          </section>
        </aside>

        <main className="stage">
          <BaseplateViewport meshes={evaluation?.meshPreview ?? []} />
        </main>
      </div>
    </div>
  );
}
