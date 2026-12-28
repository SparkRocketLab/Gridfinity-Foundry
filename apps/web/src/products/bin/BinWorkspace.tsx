import { useMemo, useState } from "react";
import {
  DocumentSession,
  binShellFeature,
  configureStandaloneBinCommand,
  removeBinCellCommand,
  restoreBinCellCommand,
  type ConfigureStandaloneBinOptions,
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
  type StudioDocument,
} from "@gridfinity-studio/document";
import {
  DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
  DEFAULT_BIN_WALL_THICKNESS_MM,
  DEFAULT_INSERT_BUILD_PLATE_MM,
  GRIDFINITY,
  buildBinShellFeature,
  clampCompartmentCount,
  defaultBinLabelSide,
  defaultBinScoopSide,
  footprintMm,
  heightMm,
  isFullRectangleOccupancy,
  normalizeOccupancy,
  oppositeBinFrontSide,
} from "@gridfinity-studio/gridfinity";
import { LucideIcon } from "../../studio/LucideIcon";
import { BinCellEditor } from "./BinCellEditor";
import { binExportFilename } from "@gridfinity-studio/exporters";
import { BaseplateViewport } from "../../geometry/BaseplateViewport";
import {
  colorInsertMeshes,
  DEFAULT_INSERT_COLOR,
} from "../inserts/colorInsertMeshes";
import { readPreviewColors } from "../../persist/preferences";
import { formatLengthProduct } from "../../units";
import { LengthField, NumericField } from "../../studio/DraftNumericField";
import { GeometryExportDialog } from "../../studio/ExportDialog";
import {
  GeometryPipelineStatus,
  meshPipelineStatus,
  solidPipelineStatus,
} from "../../studio/GeometryPipelineStatus";
import { useGeometryPipeline } from "../../studio/useGeometryPipeline";
import {
  useDocumentWorkspace,
  useWorkspaceChrome,
} from "../../studio/useDocumentWorkspace";
import type { ProductWorkspaceProps } from "../../studio/types";
import {
  interiorWallLimitMessage,
  wallLimitMessage,
} from "./binValidation";

const DEFAULT_BIN_ID = "bin-1";
const DEFAULT_CUSTOM_LABEL_MM = 40;

function createInitialSession(
  saved: StudioDocument | undefined,
  plate: { widthMm: number; depthMm: number },
): DocumentSession {
  if (saved) {
    return new DocumentSession(saved);
  }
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
        buildPlateWidthMm: plate.widthMm,
        buildPlateDepthMm: plate.depthMm,
      }),
    ],
  });
}

export function BinWorkspace({
  lengthUnit,
  onChromeChange,
  active,
  saved,
  buildPlateMm,
  onSaveError,
}: ProductWorkspaceProps) {
  const plate = buildPlateMm ?? {
    widthMm: DEFAULT_INSERT_BUILD_PLATE_MM,
    depthMm: DEFAULT_INSERT_BUILD_PLATE_MM,
  };
  const [previewColors] = useState(readPreviewColors);
  const [binColor, setBinColor] = useState(previewColors.baseColor);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [cellEdit, setCellEdit] = useState(false);
  const {
    session,
    doc,
    dispatch,
    undo,
    redo,
    saveAndRename,
  } = useDocumentWorkspace({
    saved,
    product: "box",
    createSession: () => createInitialSession(saved?.project.document, plate),
    onSaveError,
    onAfterHistory: () => setValidationError(null),
  });

  const bin = binShellFeature(doc);

  const pipeline = useGeometryPipeline({
    doc,
    kind: "bin",
    enabled: active,
    filename: (_evaluation, format) =>
      binExportFilename(
        bin?.unitsX ?? 1,
        bin?.unitsY ?? 1,
        bin?.heightUnits ?? 1,
        format,
      ),
    colors: {
      baseColor: binColor,
      insertColor: previewColors.insertColor,
    },
  });

  const outer = bin
    ? footprintMm(bin.unitsX, bin.unitsY, doc.gridfinity)
    : null;
  const printHeight = bin ? heightMm(bin.heightUnits, doc.gridfinity) : null;
  const labelLengthCustom = (bin?.labelLengthMm ?? 0) > 0;
  const compartmentsX = clampCompartmentCount(bin?.compartmentsX ?? 1);
  const compartmentsY = clampCompartmentCount(bin?.compartmentsY ?? 1);
  const hasDividers = compartmentsX * compartmentsY > 1;
  const interiorWall =
    bin?.interiorWallThicknessMm ?? DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM;

  const shortSidePair = (
    unitsX: number,
    unitsY: number,
    cx = compartmentsX,
    cy = compartmentsY,
  ) => {
    const labelSide = defaultBinLabelSide(unitsX, unitsY, cx, cy);
    return {
      frontSide: labelSide,
      fingerScoopSide: oppositeBinFrontSide(labelSide),
    };
  };

  const previewMeshes = useMemo(
    () =>
      colorInsertMeshes(pipeline.evaluation?.meshPreview ?? [], {
        binColor,
        insertColor: DEFAULT_INSERT_COLOR,
      }),
    [pipeline.evaluation?.meshPreview, binColor],
  );

  const patchBin = (
    patch: ConfigureStandaloneBinOptions,
    options?: { coalesce?: boolean },
  ) => {
    if (!bin) {
      return;
    }
    const next = dispatch(configureStandaloneBinCommand(patch), options);
    const updated = binShellFeature(next);
    if (!updated) {
      return;
    }
    const requestedWall = patch.wallThicknessMm ?? bin.wallThicknessMm;
    const requestedInterior =
      patch.interiorWallThicknessMm ??
      bin.interiorWallThicknessMm ??
      DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM;
    setValidationError(
      wallLimitMessage(requestedWall, updated.wallThicknessMm) ??
        interiorWallLimitMessage(
          requestedInterior,
          updated.interiorWallThicknessMm ??
            DEFAULT_BIN_INTERIOR_WALL_THICKNESS_MM,
        ),
    );
  };

  useWorkspaceChrome({
    active,
    onChromeChange,
    session,
    doc,
    saveAndRename,
    undo,
    redo,
    canExport: pipeline.canExport && Boolean(bin),
    onExport: (format) => {
      void pipeline.download(format);
    },
  });

  return (
    <>
      <div className="workspace">
        <aside className="dock">
          {bin ? (
            <>
              <section>
                <h2>Size</h2>
                <label className="field">
                  <span>Width (units)</span>
                  <NumericField
                    min={1}
                    max={50}
                    step={1}
                    value={bin.unitsX}
                    onCommit={(value) => {
                      patchBin(
                        {
                          unitsX: value,
                          ...shortSidePair(value, bin.unitsY),
                        },
                        { coalesce: true },
                      );
                    }}
                  />
                </label>
                <label className="field">
                  <span>Depth (units)</span>
                  <NumericField
                    min={1}
                    max={50}
                    step={1}
                    value={bin.unitsY}
                    onCommit={(value) => {
                      patchBin(
                        {
                          unitsY: value,
                          ...shortSidePair(bin.unitsX, value),
                        },
                        { coalesce: true },
                      );
                    }}
                  />
                </label>
                <label className="field">
                  <span>Height (units)</span>
                  <NumericField
                    min={1}
                    max={20}
                    step={1}
                    value={bin.heightUnits}
                    onCommit={(value) =>
                      patchBin({ heightUnits: value }, { coalesce: true })
                    }
                  />
                </label>
                {outer && printHeight ? (
                  <p className="field-hint">
                    {formatLengthProduct(
                      [outer.widthMm, outer.depthMm, printHeight],
                      lengthUnit,
                    )}
                    {bin &&
                    !isFullRectangleOccupancy(
                      bin.unitsX,
                      bin.unitsY,
                      bin.occupiedCells,
                    )
                      ? ` · ${normalizeOccupancy(bin.unitsX, bin.unitsY, bin.occupiedCells).length} cells`
                      : ""}
                  </p>
                ) : null}
                <button
                  type="button"
                  className={
                    cellEdit
                      ? "bin-cell-edit-toggle active"
                      : "bin-cell-edit-toggle"
                  }
                  aria-pressed={cellEdit}
                  onClick={() => setCellEdit((value) => !value)}
                >
                  <LucideIcon name="grid-3x3" className="btn-icon" />
                  Edit cells
                </button>
              </section>

              <section>
                <h2>Shell</h2>
                <label className="field">
                  <span>Style</span>
                  <span className="field-shell">
                    <select
                      value={bin.binStyle ?? "normal"}
                      onChange={(e) =>
                        patchBin({ binStyle: e.target.value as BinStyle })
                      }
                    >
                      {BIN_STYLES.map((style) => (
                        <option key={style} value={style}>
                          {style === "lightweight"
                            ? "Lightweight"
                            : style === "filled"
                              ? "Filled"
                              : "Normal"}
                        </option>
                      ))}
                    </select>
                  </span>
                </label>
                {bin.binStyle === "filled" ? (
                  <p className="field-hint">
                    A solid blank with the Gridfinity outside, for cutting in
                    another CAD tool.
                  </p>
                ) : (
                  <label className="field">
                    <span>Wall thickness</span>
                    <LengthField
                      valueMm={bin.wallThicknessMm}
                      minMm={0.8}
                      maxMm={20}
                      unit={lengthUnit}
                      onCommitMm={(mm) =>
                        patchBin({ wallThicknessMm: mm }, { coalesce: true })
                      }
                    />
                  </label>
                )}
              </section>

              <section>
                <h2>Features</h2>
                <label className="field toggle">
                  <span className="toggle-control">
                    <input
                      type="checkbox"
                      checked={bin.magnets}
                      onChange={(e) => patchBin({ magnets: e.target.checked })}
                    />
                    <span className="toggle-track" aria-hidden="true" />
                  </span>
                  <span>Magnet holes</span>
                </label>
                {bin.binStyle === "filled" ? null : (
                <>
                <label className="field toggle">
                  <span className="toggle-control">
                    <input
                      type="checkbox"
                      checked={bin.labelSlot}
                      onChange={(e) => {
                        if (!e.target.checked) {
                          patchBin({ labelSlot: false });
                          return;
                        }
                        const sides = shortSidePair(bin.unitsX, bin.unitsY);
                        patchBin({
                          labelSlot: true,
                          frontSide: sides.frontSide,
                          ...(bin.fingerScoop
                            ? { fingerScoopSide: sides.fingerScoopSide }
                            : {}),
                        });
                      }}
                    />
                    <span className="toggle-track" aria-hidden="true" />
                  </span>
                  <span>Labels</span>
                </label>
                {bin.labelSlot ? (
                  <>
                    <label className="field">
                      <span>Label edge</span>
                      <span className="field-shell">
                        <select
                          value={bin.frontSide}
                          onChange={(e) => {
                            const frontSide = e.target.value as BinFrontSide;
                            patchBin({
                              frontSide,
                              ...(bin.fingerScoop
                                ? {
                                    fingerScoopSide:
                                      oppositeBinFrontSide(frontSide),
                                  }
                                : {}),
                            });
                          }}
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
                          value={bin.labelStyle ?? "tape12"}
                          onChange={(e) =>
                            patchBin({
                              labelStyle: e.target.value as BinLabelStyle,
                            })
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
                            patchBin({
                              labelLengthMm:
                                e.target.value === "custom"
                                  ? DEFAULT_CUSTOM_LABEL_MM
                                  : 0,
                            })
                          }
                        >
                          <option value="full">Full side</option>
                          <option value="custom">Custom</option>
                        </select>
                      </span>
                    </label>
                    {labelLengthCustom ? (
                      <label className="field">
                        <span>Length</span>
                        <LengthField
                          valueMm={bin.labelLengthMm}
                          minMm={8}
                          maxMm={400}
                          stepMm={1}
                          unit={lengthUnit}
                          onCommitMm={(mm) =>
                            patchBin(
                              { labelLengthMm: mm },
                              { coalesce: true },
                            )
                          }
                        />
                      </label>
                    ) : null}
                  </>
                ) : null}
                <label className="field toggle">
                  <span className="toggle-control">
                    <input
                      type="checkbox"
                      checked={bin.fingerScoop === true}
                      onChange={(e) => {
                        if (e.target.checked) {
                          patchBin({
                            fingerScoop: true,
                            fingerScoopSide: bin.labelSlot
                              ? oppositeBinFrontSide(bin.frontSide)
                              : defaultBinScoopSide(
                                  bin.unitsX,
                                  bin.unitsY,
                                  compartmentsX,
                                  compartmentsY,
                                ),
                            fingerScoopRadiusMm:
                              GRIDFINITY.fingerScoopRadiusMm,
                          });
                          return;
                        }
                        patchBin({ fingerScoop: false });
                      }}
                    />
                    <span className="toggle-track" aria-hidden="true" />
                  </span>
                  <span>Scoop</span>
                </label>
                {bin.fingerScoop ? (
                  <>
                    <label className="field">
                      <span>Scoop edge</span>
                      <span className="field-shell">
                        <select
                          value={
                            bin.fingerScoopSide ??
                            (bin.labelSlot
                              ? oppositeBinFrontSide(bin.frontSide)
                              : defaultBinScoopSide(
                                  bin.unitsX,
                                  bin.unitsY,
                                  compartmentsX,
                                  compartmentsY,
                                ))
                          }
                          onChange={(e) =>
                            patchBin({
                              fingerScoopSide: e.target
                                .value as BinFrontSide,
                            })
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
                      <span>Radius</span>
                      <LengthField
                        valueMm={
                          bin.fingerScoopRadiusMm ??
                          GRIDFINITY.fingerScoopRadiusMm
                        }
                        minMm={GRIDFINITY.fingerScoopRadiusMinMm}
                        maxMm={GRIDFINITY.fingerScoopRadiusMaxMm}
                        stepMm={1}
                        unit={lengthUnit}
                        onCommitMm={(mm) =>
                          patchBin(
                            { fingerScoopRadiusMm: mm },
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
                      checked={hasDividers}
                      onChange={(e) => {
                        if (e.target.checked) {
                          const cx = Math.max(2, compartmentsX);
                          patchBin({
                            compartmentsX: cx,
                            compartmentsY,
                            ...shortSidePair(bin.unitsX, bin.unitsY, cx, compartmentsY),
                          });
                          return;
                        }
                        patchBin({
                          compartmentsX: 1,
                          compartmentsY: 1,
                          ...shortSidePair(bin.unitsX, bin.unitsY, 1, 1),
                        });
                      }}
                    />
                    <span className="toggle-track" aria-hidden="true" />
                  </span>
                  <span>Dividers</span>
                </label>
                {hasDividers ? (
                  <>
                    <label className="field">
                      <span>Compartments X</span>
                      <NumericField
                        min={1}
                        max={12}
                        step={1}
                        value={compartmentsX}
                        onCommit={(value) =>
                          patchBin(
                            {
                              compartmentsX: value,
                              ...shortSidePair(
                                bin.unitsX,
                                bin.unitsY,
                                value,
                                compartmentsY,
                              ),
                            },
                            { coalesce: true },
                          )
                        }
                      />
                    </label>
                    <label className="field">
                      <span>Compartments Y</span>
                      <NumericField
                        min={1}
                        max={12}
                        step={1}
                        value={compartmentsY}
                        onCommit={(value) =>
                          patchBin(
                            {
                              compartmentsY: value,
                              ...shortSidePair(
                                bin.unitsX,
                                bin.unitsY,
                                compartmentsX,
                                value,
                              ),
                            },
                            { coalesce: true },
                          )
                        }
                      />
                    </label>
                    <label className="field">
                      <span>Interior wall</span>
                      <LengthField
                        valueMm={interiorWall}
                        minMm={0.8}
                        maxMm={20}
                        unit={lengthUnit}
                        onCommitMm={(mm) =>
                          patchBin(
                            { interiorWallThicknessMm: mm },
                            { coalesce: true },
                          )
                        }
                      />
                    </label>
                  </>
                ) : null}
                </>
                )}
                <span className="field-label">Stacking lip</span>
                <div
                  className="mode-switch"
                  role="radiogroup"
                  aria-label="Stacking lip"
                >
                  {LIP_DESIGNS.map((design) => (
                    <button
                      key={design}
                      type="button"
                      role="radio"
                      aria-checked={bin.lipDesign === design}
                      className={
                        bin.lipDesign === design ? "active" : undefined
                      }
                      onClick={() => patchBin({ lipDesign: design })}
                    >
                      {design === "default" ? "Default" : "None"}
                    </button>
                  ))}
                </div>
              </section>

              <section>
                <h2>Preview</h2>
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
            </>
          ) : null}

          {validationError ? (
            <p className="error" role="status">
              {validationError}
            </p>
          ) : null}
          {pipeline.error ? (
            <p className="error" role="alert">
              {pipeline.error}
            </p>
          ) : null}
          {(pipeline.evaluation?.diagnostics ?? []).some(
            (item) => item.severity === "warning",
          ) ? (
            <ul className="layout-issues">
              {(pipeline.evaluation?.diagnostics ?? [])
                .filter((item) => item.severity === "warning")
                .map((note, index) => (
                  <li key={`warn-${index}`} className="is-warn">
                    {note.message}
                  </li>
                ))}
            </ul>
          ) : null}
          <section className="dock-status">
            <GeometryPipelineStatus
              mesh={meshPipelineStatus(pipeline.busy)}
              solid={solidPipelineStatus(
                pipeline.busy,
                pipeline.solidProgress,
              )}
            />
          </section>
        </aside>

        <main className="stage">
          <BaseplateViewport
            meshes={previewMeshes}
            generating={
              pipeline.busy && !pipeline.evaluation?.meshPreview.length
            }
          />
          {cellEdit && bin ? (
            <BinCellEditor
              unitsX={bin.unitsX}
              unitsY={bin.unitsY}
              occupiedCells={bin.occupiedCells}
              profile={doc.gridfinity}
              onRemove={(col, row) => {
                dispatch(removeBinCellCommand(col, row));
              }}
              onRestore={(col, row) => {
                dispatch(restoreBinCellCommand(col, row));
              }}
            />
          ) : null}
        </main>
      </div>
      <GeometryExportDialog
        exportUi={pipeline.exportUi}
        onDismiss={pipeline.dismissExport}
      />
    </>
  );
}
