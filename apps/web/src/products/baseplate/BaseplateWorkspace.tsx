import { useEffect, useMemo, useState } from "react";
import {
  DocumentSession,
  configureBaseplateCommand,
  type Command,
  type ConfigureBaseplateOptions,
} from "@gridfinity-studio/app-core";
import {
  createEmptyDocument,
  DEFAULT_GRIDFINITY_PROFILE,
  type StudioDocument,
} from "@gridfinity-studio/document";
import {
  DEFAULT_BUILD_PLATE_MM,
  DRAWER_EDGE_CLEARANCE_MM,
  baseplateOuterSizeMm,
  buildBaseplateFeature,
  clampGridSizeMm,
  spacersFromBias,
  splitBaseplatePlan,
  unitsFromDrawerMm,
} from "@gridfinity-studio/gridfinity";
import { baseplateExportFilename } from "@gridfinity-studio/exporters";
import { BaseplateViewport } from "../../geometry/BaseplateViewport";
import { DEFAULT_BASEPLATE_COLOR } from "../../geometry/meshColors";
import {
  formatLength,
  formatLengthProduct,
} from "../../units";
import { LengthField, NumericField } from "../../studio/DraftNumericField";
import { GeometryExportDialog } from "../../studio/ExportDialog";
import {
  GeometryPipelineStatus,
  meshPipelineStatus,
  solidPipelineStatus,
} from "../../studio/GeometryPipelineStatus";
import { useGeometryPipeline } from "../../studio/useGeometryPipeline";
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
  const [doc, setDoc] = useState(session.Document);
  const [customGridSize, setCustomGridSize] = useState(false);
  const [sizeByDrawer, setSizeByDrawer] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState(126);
  const [drawerDepth, setDrawerDepth] = useState(84);
  const [widthSpacers, setWidthSpacers] = useState(false);
  const [depthSpacers, setDepthSpacers] = useState(false);
  const [plateColor, setPlateColor] = useState(DEFAULT_BASEPLATE_COLOR);

  const plate = doc.features.find((feature) => feature.kind === "baseplate");
  const plateStyle = plate
    ? plateStyleFromFlags(
        plate.magnets,
        plate.screws,
        plate.ultralight === true,
      )
    : "lightweight";

  const pipeline = useGeometryPipeline({
    doc,
    kind: "baseplate",
    filename: (evaluation, format) =>
      baseplateExportFilename(
        plate && plate.kind === "baseplate" ? plate.unitsX : 1,
        plate && plate.kind === "baseplate" ? plate.unitsY : 1,
        doc.gridfinity.gridSizeMm,
        evaluation.meshPreview.length > 1,
        format,
      ),
    splitZip: (evaluation) => evaluation.meshPreview.length > 1,
  });

  const previewMeshes = useMemo(
    () =>
      (pipeline.evaluation?.meshPreview ?? []).map((mesh) => ({
        ...mesh,
        color: plateColor,
      })),
    [pipeline.evaluation?.meshPreview, plateColor],
  );

  const drawerFit = useMemo(
    () =>
      unitsFromDrawerMm(
        drawerWidth,
        drawerDepth,
        clampGridSizeMm(doc.gridfinity.gridSizeMm),
      ),
    [drawerWidth, drawerDepth, doc.gridfinity.gridSizeMm],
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
    ? baseplateOuterSizeMm(
        plate.unitsX,
        plate.unitsY,
        doc.gridfinity,
        {
          westMm: plate.spacerWestMm,
          eastMm: plate.spacerEastMm,
          southMm: plate.spacerSouthMm,
          northMm: plate.spacerNorthMm,
        },
        {
          magnets: plate.magnets,
          screws: plate.screws,
        },
      )
    : null;

  const dispatch = (
    command: Command,
    options?: { coalesce?: boolean },
  ): StudioDocument => {
    const next = session.dispatch(command, options);
    setDoc(next);
    return next;
  };

  const patchPlate = (
    patch: ConfigureBaseplateOptions,
    options?: { coalesce?: boolean },
  ) => {
    dispatch(configureBaseplateCommand(patch), options);
  };

  useEffect(() => {
    if (!sizeByDrawer || !plate || plate.kind !== "baseplate") {
      return;
    }
    if (
      plate.unitsX === drawerFit.unitsX &&
      plate.unitsY === drawerFit.unitsY &&
      plate.spacerWestMm === edgeSpacers.westMm &&
      plate.spacerEastMm === edgeSpacers.eastMm &&
      plate.spacerSouthMm === edgeSpacers.southMm &&
      plate.spacerNorthMm === edgeSpacers.northMm
    ) {
      return;
    }
    patchPlate(
      {
        unitsX: drawerFit.unitsX,
        unitsY: drawerFit.unitsY,
        spacerWestMm: edgeSpacers.westMm,
        spacerEastMm: edgeSpacers.eastMm,
        spacerSouthMm: edgeSpacers.southMm,
        spacerNorthMm: edgeSpacers.northMm,
      },
      { coalesce: true },
    );
  }, [
    sizeByDrawer,
    drawerFit.unitsX,
    drawerFit.unitsY,
    edgeSpacers.westMm,
    edgeSpacers.eastMm,
    edgeSpacers.southMm,
    edgeSpacers.northMm,
    plate,
  ]);

  const applyDoc = (next: StudioDocument) => {
    setDoc(next);
    setCustomGridSize(
      next.gridfinity.gridSizeMm !== DEFAULT_GRIDFINITY_PROFILE.gridSizeMm,
    );
    if (!sizeByDrawer) {
      return;
    }
    const base = next.features.find((feature) => feature.kind === "baseplate");
    if (base?.kind !== "baseplate") {
      return;
    }
    setDrawerWidth(base.unitsX * next.gridfinity.gridSizeMm);
    setDrawerDepth(base.unitsY * next.gridfinity.gridSizeMm);
    setWidthSpacers(base.spacerWestMm + base.spacerEastMm > 0);
    setDepthSpacers(base.spacerSouthMm + base.spacerNorthMm > 0);
  };

  const undo = () => applyDoc(session.undo());
  const redo = () => applyDoc(session.redo());

  useEffect(() => {
    if (!active) {
      return;
    }
    onChromeChange({
      canUndo: session.CanUndo,
      canRedo: session.CanRedo,
      canExport: pipeline.canExport,
      exportFormats: ["stl", "step", "bambu-3mf"],
      onUndo: undo,
      onRedo: redo,
      onExport: (format) => {
        if (format === "png") {
          return;
        }
        void pipeline.download(format);
      },
    });
  }, [
    active,
    pipeline.canExport,
    pipeline.download,
    onChromeChange,
    session.CanUndo,
    session.CanRedo,
    doc,
  ]);

  const toggleSizeByDrawer = (enabled: boolean) => {
    if (enabled && plate && plate.kind === "baseplate") {
      setDrawerWidth(plate.unitsX * clampGridSizeMm(doc.gridfinity.gridSizeMm));
      setDrawerDepth(plate.unitsY * clampGridSizeMm(doc.gridfinity.gridSizeMm));
      setWidthSpacers(false);
      setDepthSpacers(false);
    }
    setSizeByDrawer(enabled);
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
                onChange={(e) =>
                  patchPlate(flagsFromPlateStyle(e.target.value as PlateStyle))
                }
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
                  <LengthField
                    valueMm={drawerWidth}
                    minMm={10}
                    maxMm={2000}
                    stepMm={1}
                    unit={lengthUnit}
                    onCommitMm={setDrawerWidth}
                  />
                </label>
                <label className="field">
                  <span>Drawer depth</span>
                  <LengthField
                    valueMm={drawerDepth}
                    minMm={10}
                    maxMm={2000}
                    stepMm={1}
                    unit={lengthUnit}
                    onCommitMm={setDrawerDepth}
                  />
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
              <NumericField
                min={1}
                max={50}
                step={1}
                disabled={sizeByDrawer}
                value={plate && plate.kind === "baseplate" ? plate.unitsX : 1}
                onCommit={(value) =>
                  patchPlate({ unitsX: value }, { coalesce: true })
                }
              />
            </label>
            <label className="field">
              <span>Rows</span>
              <NumericField
                min={1}
                max={50}
                step={1}
                disabled={sizeByDrawer}
                value={plate && plate.kind === "baseplate" ? plate.unitsY : 1}
                onCommit={(value) =>
                  patchPlate({ unitsY: value }, { coalesce: true })
                }
              />
            </label>
          </section>

          <section>
            <h2>Advanced Options</h2>
            <label className="field toggle">
              <span className="toggle-control">
                <input
                  type="checkbox"
                  checked={Boolean(plate && plate.splitToBuildPlate)}
                  onChange={(e) =>
                    patchPlate({ splitToBuildPlate: e.target.checked })
                  }
                />
                <span className="toggle-track" aria-hidden="true" />
              </span>
              <span>Split to build plate</span>
            </label>
            {plate && plate.splitToBuildPlate ? (
              <>
                <label className="field">
                  <span>Width</span>
                  <LengthField
                    valueMm={plate.buildPlateWidthMm}
                    minMm={40}
                    maxMm={600}
                    stepMm={1}
                    unit={lengthUnit}
                    onCommitMm={(mm) =>
                      patchPlate(
                        { buildPlateWidthMm: mm },
                        { coalesce: true },
                      )
                    }
                  />
                </label>
                <label className="field">
                  <span>Depth</span>
                  <LengthField
                    valueMm={plate.buildPlateDepthMm}
                    minMm={40}
                    maxMm={600}
                    stepMm={1}
                    unit={lengthUnit}
                    onCommitMm={(mm) =>
                      patchPlate(
                        { buildPlateDepthMm: mm },
                        { coalesce: true },
                      )
                    }
                  />
                </label>
              </>
            ) : null}
            <label className="field toggle">
              <span className="toggle-control">
                <input
                  type="checkbox"
                  checked={plate?.interconnects === true}
                  onChange={(e) =>
                    patchPlate({ interconnects: e.target.checked })
                  }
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
                      patchPlate({
                        gridSizeMm: DEFAULT_GRIDFINITY_PROFILE.gridSizeMm,
                      });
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
                <LengthField
                  valueMm={doc.gridfinity.gridSizeMm}
                  minMm={10}
                  maxMm={100}
                  stepMm={0.5}
                  unit={lengthUnit}
                  onCommitMm={(mm) =>
                    patchPlate({ gridSizeMm: mm }, { coalesce: true })
                  }
                />
              </label>
            ) : null}
          </section>

          <section className="dock-status">
            <h2>Dimensions</h2>
            {outer ? (
              <p>
                Plate{" "}
                {formatLengthProduct(
                  [outer.widthMm, outer.depthMm, outer.heightMm],
                  lengthUnit,
                )}
              </p>
            ) : (
              <p>No baseplate yet</p>
            )}
            {sizeByDrawer ? (
              <p>
                {formatLength(DRAWER_EDGE_CLEARANCE_MM, lengthUnit)} clearance
                each side
                {widthSpacers || depthSpacers
                  ? ` ù spacers ${formatLengthProduct(
                      [
                        widthSpacers ? drawerFit.spacerBudgetWidthMm : 0,
                        depthSpacers ? drawerFit.spacerBudgetDepthMm : 0,
                      ],
                      lengthUnit,
                    )}`
                  : drawerFit.spacerBudgetWidthMm > 0 ||
                      drawerFit.spacerBudgetDepthMm > 0
                    ? ` ù spacer budget ${formatLengthProduct(
                        [
                          drawerFit.spacerBudgetWidthMm,
                          drawerFit.spacerBudgetDepthMm,
                        ],
                        lengthUnit,
                      )} unused`
                    : ""}
              </p>
            ) : null}
            {plan && plate?.splitToBuildPlate ? (
              <p>
                {plan.segments.length} segment
                {plan.segments.length === 1 ? "" : "s"}
                {" ù "}
                max {plan.maxCellsX}ù{plan.maxCellsY} per bed
              </p>
            ) : null}
            <GeometryPipelineStatus
              mesh={meshPipelineStatus(pipeline.busy)}
              solid={solidPipelineStatus(
                pipeline.busy,
                pipeline.solidProgress,
              )}
            />
            {pipeline.evaluation?.diagnostics[0] ? (
              <p className="hint">{pipeline.evaluation.diagnostics[0].message}</p>
            ) : null}
            {pipeline.error ? <p className="error">{pipeline.error}</p> : null}
          </section>
        </aside>

        <main className="stage">
          <BaseplateViewport
            meshes={previewMeshes}
            generating={
              pipeline.busy && !pipeline.evaluation?.meshPreview.length
            }
          />
        </main>
      </div>
      <GeometryExportDialog
        exportUi={pipeline.exportUi}
        onDismiss={pipeline.dismissExport}
      />
    </>
  );
}
