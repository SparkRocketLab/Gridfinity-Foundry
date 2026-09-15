import type { RefObject } from "react";
import type { Command } from "@gridfinity-studio/app-core";
import {
  prepareInsertLayoutCommand,
  setAllToolsPocketDepthCommand,
  setInsertCustomGridCommand,
  setInsertCustomGridSizeCommand,
  setInsertGridSizeMmCommand,
  setInsertGridUnitsCommand,
  setInsertPocketOffsetCommand,
  setInsertLipDesignCommand,
  setInsertSplitToBuildPlateCommand,
  setInsertBuildPlateSizeCommand,
  setTraceOffsetCommand,
  setPocketShapeSizeCommand,
  setPocketShapeDepthCommand,
  setTopTextContentCommand,
  setTopTextSizeCommand,
} from "@gridfinity-studio/app-core";
import type {
  Feature,
  GridfinityProfile,
  Tool,
  ToolOutlineIssue,
} from "@gridfinity-studio/document";
import {
  DEFAULT_INSERT_BUILD_PLATE_MM,
  FINGER_NOTCH_DIAMETER_MIN_MM,
  FINGER_NOTCH_DIAMETER_MAX_MM,
  POCKET_SHAPE_SIZE_MIN_MM,
  POCKET_SHAPE_SIZE_MAX_MM,
  TOP_TEXT_SIZE_MIN_MM,
  TOP_TEXT_SIZE_MAX_MM,
  TRACE_OFFSET_LEVELS,
  clampPocketShapeSizeMm,
  clampUnitCount,
  isBuiltinPocketShape,
  isTopText,
  splitBaseplatePlan,
  type PocketShapeKind,
  type TraceOffsetLevel,
} from "@gridfinity-studio/gridfinity";
import {
  FieldToggle,
  LipDesignRadios,
  SplitBuildPlateFields,
} from "../../studio/DockControls";
import { LengthField, NumericField } from "../../studio/DraftNumericField";
import {
  displayToMm,
  lengthBound,
  lengthLabel,
  lengthStep,
  mmToDisplay,
  type LengthUnit,
} from "../../units";
import { PocketStackTip } from "./PocketStackTip";
import {
  isBoundsWarning,
  issuePrimaryToolId,
  outlineIssueMessage,
} from "./insertIssues";

type BinShell = Extract<Feature, { kind: "binShell" }>;

export type InsertLayoutDockProps = {
  bin: BinShell;
  gridfinity: GridfinityProfile;
  tools: Tool[];
  lengthUnit: LengthUnit;
  pocketDepth: number;
  pocketOffset: number;
  insertHeight: { stackMm: number; heightUnits: number };
  traceLevel: TraceOffsetLevel;
  traceOffset: number;
  layoutIssues: ToolOutlineIssue[];
  layoutCollisionIds: Set<string>;
  layoutWarnIds: Set<string>;
  selectedToolId: string | null;
  selected: Tool | undefined;
  drawingNotch: boolean;
  editingNotch: { diameterMm: number; depthMm: number } | null;
  editingPocketShape: {
    kind: PocketShapeKind;
    widthMm?: number;
    depthMm?: number;
    sizeMm?: number;
    cutDepthMm: number;
  } | null;
  editingTopText: { content: string; sizeMm: number } | null;
  topTextInputRef: RefObject<HTMLInputElement | null>;
  dispatch: (
    command: Command,
    options?: { coalesce?: boolean },
  ) => unknown;
  onSelectTool: (toolId: string) => void;
  onRenameTool: (toolId: string, name: string) => void;
  onAddPocketShape: (kind: PocketShapeKind) => void;
  onAddFingerNotch: () => void;
  onAddTopText: () => void;
  onCancelNotchDraw: () => void;
  onSetNotchDiameter: (diameterMm: number) => void;
  onSetNotchDepth: (depthMm: number) => void;
  onRotateSelected: () => void;
  onDeleteSelected: () => void;
};

export function InsertLayoutDock({
  bin,
  gridfinity,
  tools,
  lengthUnit,
  pocketDepth,
  pocketOffset,
  insertHeight,
  traceLevel,
  traceOffset,
  layoutIssues,
  layoutCollisionIds,
  layoutWarnIds,
  selectedToolId,
  selected,
  drawingNotch,
  editingNotch,
  editingPocketShape,
  editingTopText,
  topTextInputRef,
  dispatch,
  onSelectTool,
  onRenameTool,
  onAddPocketShape,
  onAddFingerNotch,
  onAddTopText,
  onCancelNotchDraw,
  onSetNotchDiameter,
  onSetNotchDepth,
  onRotateSelected,
  onDeleteSelected,
}: InsertLayoutDockProps) {
  const unit = lengthLabel(lengthUnit);

  return (
    <section>
      <h2>Layout</h2>
      <p className="hint">
        {bin.customGrid
          ? "Set the Gridfinity grid. Drag to rearrange, or auto-place to pack into this size."
          : "The bin grows to fit your traces. Drag to rearrange, or auto-place to pack them tightly."}
      </p>
      <label className="field">
        <span className="field-label">
          Pocket depth
          <PocketStackTip label="Pocket depth" />
        </span>
        <LengthField
          valueMm={pocketDepth}
          minMm={1}
          maxMm={80}
          stepMm={0.5}
          unit={lengthUnit}
          onCommitMm={(mm) => dispatch(setAllToolsPocketDepthCommand(mm))}
        />
      </label>
      <label className="field">
        <span className="field-label">
          Pocket offset
          <PocketStackTip label="Pocket offset" />
        </span>
        <LengthField
          valueMm={pocketOffset}
          minMm={0.4}
          maxMm={20}
          stepMm={0.5}
          unit={lengthUnit}
          onCommitMm={(mm) => dispatch(setInsertPocketOffsetCommand(mm))}
        />
      </label>
      <p className="hint insert-height">
        Print height {insertHeight.stackMm.toFixed(1)} mm
        {" · "}
        {insertHeight.heightUnits.toFixed(1)}U
      </p>
      <FieldToggle
        checked={bin.customGrid === true}
        label="Custom Overall Size"
        onChange={(checked) => dispatch(setInsertCustomGridCommand(checked))}
      />
      {bin.customGrid ? (
        <>
          <label className="field">
            <span>Grid width</span>
            <span className="field-shell">
              <input
                type="number"
                min={1}
                max={50}
                step={1}
                value={bin.unitsX}
                onChange={(e) =>
                  dispatch(
                    setInsertGridUnitsCommand(
                      clampUnitCount(Number(e.target.value)),
                      bin.unitsY,
                    ),
                    { coalesce: true },
                  )
                }
              />
              <span className="field-suffix">U</span>
            </span>
          </label>
          <label className="field">
            <span>Grid length</span>
            <span className="field-shell">
              <input
                type="number"
                min={1}
                max={50}
                step={1}
                value={bin.unitsY}
                onChange={(e) =>
                  dispatch(
                    setInsertGridUnitsCommand(
                      bin.unitsX,
                      clampUnitCount(Number(e.target.value)),
                    ),
                    { coalesce: true },
                  )
                }
              />
              <span className="field-suffix">U</span>
            </span>
          </label>
        </>
      ) : null}
      <FieldToggle
        checked={bin.customGridSize === true}
        label="Custom Grid Size"
        onChange={(checked) =>
          dispatch(setInsertCustomGridSizeCommand(checked))
        }
      />
      {bin.customGridSize ? (
        <label className="field">
          <span>Grid size</span>
          <LengthField
            valueMm={gridfinity.gridSizeMm}
            minMm={10}
            maxMm={100}
            stepMm={0.5}
            unit={lengthUnit}
            onCommitMm={(mm) =>
              dispatch(setInsertGridSizeMmCommand(mm), { coalesce: true })
            }
          />
        </label>
      ) : null}
      <LipDesignRadios
        value={bin.lipDesign ?? "default"}
        onChange={(design) => dispatch(setInsertLipDesignCommand(design))}
      />
      <SplitBuildPlateFields
        enabled={bin.splitToBuildPlate === true}
        widthMm={bin.buildPlateWidthMm ?? DEFAULT_INSERT_BUILD_PLATE_MM}
        depthMm={bin.buildPlateDepthMm ?? DEFAULT_INSERT_BUILD_PLATE_MM}
        lengthUnit={lengthUnit}
        onEnabledChange={(checked) =>
          dispatch(setInsertSplitToBuildPlateCommand(checked))
        }
        onSizeChange={(widthMm, depthMm) =>
          dispatch(setInsertBuildPlateSizeCommand(widthMm, depthMm), {
            coalesce: true,
          })
        }
      />
      {bin.splitToBuildPlate
        ? (() => {
            const plan = splitBaseplatePlan({
              unitsX: bin.unitsX,
              unitsY: bin.unitsY,
              buildPlateWidthMm:
                bin.buildPlateWidthMm ?? DEFAULT_INSERT_BUILD_PLATE_MM,
              buildPlateDepthMm:
                bin.buildPlateDepthMm ?? DEFAULT_INSERT_BUILD_PLATE_MM,
              splitToBuildPlate: true,
              profile: gridfinity,
            });
            return (
              <p className="hint">
                {plan.segments.length} segment
                {plan.segments.length === 1 ? "" : "s"}
                {" · "}
                max {plan.maxCellsX}×{plan.maxCellsY} per bed
              </p>
            );
          })()
        : null}
      <span className="field-label">Trace offset</span>
      <div
        className="mode-switch trace-offset"
        role="radiogroup"
        aria-label="Trace offset"
      >
        {TRACE_OFFSET_LEVELS.map((level) => (
          <button
            key={level}
            type="button"
            role="radio"
            aria-checked={traceLevel === level}
            className={traceLevel === level ? "active" : undefined}
            onClick={() => dispatch(setTraceOffsetCommand(level))}
          >
            {level === "none"
              ? "None"
              : level === "small"
                ? "Small"
                : level === "medium"
                  ? "Medium"
                  : "Large"}
          </button>
        ))}
      </div>
      {layoutIssues.length > 0 ? (
        <ul className="layout-issues">
          {layoutIssues.map((issue, index) => (
            <li
              key={`${issue.kind}-${index}`}
              className={isBoundsWarning(issue) ? "is-warn" : undefined}
            >
              <button
                type="button"
                className="issue-link"
                onClick={() => onSelectTool(issuePrimaryToolId(issue))}
              >
                {outlineIssueMessage(issue, "layout")}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <h2>Add Shapes</h2>
      <div className="layout-shape-list">
        {(
          [
            ["circle", "Circle"],
            ["square", "Square"],
            ["rectangle", "Rectangle"],
            ["hexagon", "Hexagon"],
          ] as const
        ).map(([kind, label]) => (
          <button
            key={kind}
            type="button"
            className="layout-shape"
            onClick={() => onAddPocketShape(kind)}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className={["layout-shape", drawingNotch ? "primary" : undefined]
            .filter(Boolean)
            .join(" ")}
          onClick={onAddFingerNotch}
        >
          Finger notch
        </button>
        <button type="button" className="layout-shape" onClick={onAddTopText}>
          Text
        </button>
      </div>
      {drawingNotch ? (
        <p className="hint">
          Click and drag across the bin to draw the slot. Press Esc to cancel.
        </p>
      ) : null}
      <h2>Tools</h2>
      <button
        type="button"
        className="layout-autoplace"
        onClick={() =>
          dispatch(
            prepareInsertLayoutCommand({
              arrangementId: "insert-layout",
              clearanceMm: traceOffset,
            }),
          )
        }
      >
        Auto-place
      </button>
      {tools.length === 0 ? <p className="hint">No tools yet</p> : null}
      <ul className="tool-list">
        {tools.map((tool) => (
          <li
            key={tool.id}
            className={
              [
                tool.id === selectedToolId ? "is-selected" : undefined,
                layoutCollisionIds.has(tool.id) ? "has-issue" : undefined,
                layoutWarnIds.has(tool.id) ? "has-warn" : undefined,
              ]
                .filter(Boolean)
                .join(" ") || undefined
            }
            onClick={() => {
              onCancelNotchDraw();
              onSelectTool(tool.id);
            }}
          >
            <input
              value={tool.name}
              aria-label="Tool name"
              onFocus={() => {
                onCancelNotchDraw();
                onSelectTool(tool.id);
              }}
              onChange={(e) => onRenameTool(tool.id, e.target.value)}
            />
          </li>
        ))}
      </ul>
      {editingNotch || editingPocketShape || editingTopText || selected ? (
        <div className="tool-actions">
          {editingNotch ? (
            <div className="shape-fields">
              <label className="field">
                <span>Diameter</span>
                <span className="field-shell">
                  <NumericField
                    min={lengthBound(FINGER_NOTCH_DIAMETER_MIN_MM, lengthUnit)}
                    max={lengthBound(FINGER_NOTCH_DIAMETER_MAX_MM, lengthUnit)}
                    step={lengthStep(lengthUnit, 0.5)}
                    value={mmToDisplay(editingNotch.diameterMm, lengthUnit)}
                    onCommit={(display) =>
                      onSetNotchDiameter(displayToMm(display, lengthUnit))
                    }
                  />
                  <span className="field-suffix">{unit}</span>
                </span>
              </label>
              <label className="field">
                <span>Depth</span>
                <span className="field-shell">
                  <NumericField
                    min={lengthBound(0.4, lengthUnit)}
                    max={lengthBound(80, lengthUnit)}
                    step={lengthStep(lengthUnit, 0.5)}
                    value={mmToDisplay(editingNotch.depthMm, lengthUnit)}
                    onCommit={(display) =>
                      onSetNotchDepth(displayToMm(display, lengthUnit))
                    }
                  />
                  <span className="field-suffix">{unit}</span>
                </span>
              </label>
            </div>
          ) : null}
          {editingPocketShape ? (
            <div className="shape-fields">
              {editingPocketShape.kind === "rectangle" ? (
                <>
                  <label className="field">
                    <span>Width</span>
                    <span className="field-shell">
                      <NumericField
                        min={lengthBound(POCKET_SHAPE_SIZE_MIN_MM, lengthUnit)}
                        max={lengthBound(POCKET_SHAPE_SIZE_MAX_MM, lengthUnit)}
                        step={lengthStep(lengthUnit, 0.5)}
                        value={mmToDisplay(
                          editingPocketShape.widthMm ?? 0,
                          lengthUnit,
                        )}
                        onCommit={(display) => {
                          if (!selected) {
                            return;
                          }
                          dispatch(
                            setPocketShapeSizeCommand(selected.id, {
                              widthMm: clampPocketShapeSizeMm(
                                displayToMm(display, lengthUnit),
                              ),
                              heightMm: editingPocketShape.depthMm,
                            }),
                            { coalesce: true },
                          );
                        }}
                      />
                      <span className="field-suffix">{unit}</span>
                    </span>
                  </label>
                  <label className="field">
                    <span>Length</span>
                    <span className="field-shell">
                      <NumericField
                        min={lengthBound(POCKET_SHAPE_SIZE_MIN_MM, lengthUnit)}
                        max={lengthBound(POCKET_SHAPE_SIZE_MAX_MM, lengthUnit)}
                        step={lengthStep(lengthUnit, 0.5)}
                        value={mmToDisplay(
                          editingPocketShape.depthMm ?? 0,
                          lengthUnit,
                        )}
                        onCommit={(display) => {
                          if (!selected) {
                            return;
                          }
                          dispatch(
                            setPocketShapeSizeCommand(selected.id, {
                              widthMm: editingPocketShape.widthMm,
                              heightMm: clampPocketShapeSizeMm(
                                displayToMm(display, lengthUnit),
                              ),
                            }),
                            { coalesce: true },
                          );
                        }}
                      />
                      <span className="field-suffix">{unit}</span>
                    </span>
                  </label>
                </>
              ) : (
                <label className="field">
                  <span>
                    {editingPocketShape.kind === "circle"
                      ? "Diameter"
                      : editingPocketShape.kind === "hexagon"
                        ? "Flat-to-flat"
                        : "Size"}
                  </span>
                  <span className="field-shell">
                    <NumericField
                      min={lengthBound(POCKET_SHAPE_SIZE_MIN_MM, lengthUnit)}
                      max={lengthBound(POCKET_SHAPE_SIZE_MAX_MM, lengthUnit)}
                      step={lengthStep(lengthUnit, 0.5)}
                      value={mmToDisplay(
                        editingPocketShape.sizeMm ?? 0,
                        lengthUnit,
                      )}
                      onCommit={(display) => {
                        if (!selected) {
                          return;
                        }
                        dispatch(
                          setPocketShapeSizeCommand(selected.id, {
                            sizeMm: clampPocketShapeSizeMm(
                              displayToMm(display, lengthUnit),
                            ),
                          }),
                          { coalesce: true },
                        );
                      }}
                    />
                    <span className="field-suffix">{unit}</span>
                  </span>
                </label>
              )}
              <label className="field">
                <span>Cut depth</span>
                <span className="field-shell">
                  <NumericField
                    min={lengthBound(0.4, lengthUnit)}
                    max={lengthBound(80, lengthUnit)}
                    step={lengthStep(lengthUnit, 0.5)}
                    value={mmToDisplay(
                      editingPocketShape.cutDepthMm,
                      lengthUnit,
                    )}
                    onCommit={(display) => {
                      if (!selected) {
                        return;
                      }
                      dispatch(
                        setPocketShapeDepthCommand(
                          selected.id,
                          displayToMm(display, lengthUnit),
                        ),
                        { coalesce: true },
                      );
                    }}
                  />
                  <span className="field-suffix">{unit}</span>
                </span>
              </label>
            </div>
          ) : null}
          {editingTopText && selected ? (
            <div className="shape-fields">
              <label className="field">
                <span>Text</span>
                <input
                  ref={topTextInputRef}
                  value={editingTopText.content}
                  aria-label="Top text content"
                  onChange={(e) =>
                    dispatch(
                      setTopTextContentCommand(selected.id, e.target.value),
                      { coalesce: true },
                    )
                  }
                />
              </label>
              <label className="field">
                <span>Letter height</span>
                <span className="field-shell">
                  <NumericField
                    min={lengthBound(TOP_TEXT_SIZE_MIN_MM, lengthUnit)}
                    max={lengthBound(TOP_TEXT_SIZE_MAX_MM, lengthUnit)}
                    step={lengthStep(lengthUnit, 0.5)}
                    value={mmToDisplay(editingTopText.sizeMm, lengthUnit)}
                    onCommit={(display) =>
                      dispatch(
                        setTopTextSizeCommand(
                          selected.id,
                          displayToMm(display, lengthUnit),
                        ),
                        { coalesce: true },
                      )
                    }
                  />
                  <span className="field-suffix">{unit}</span>
                </span>
              </label>
              <p className="field-hint">
                Minimum {TOP_TEXT_SIZE_MIN_MM} mm for clean 1 mm raised print.
              </p>
            </div>
          ) : null}
          {selected ? (
            <div className="tool-actions-row">
              {selected.builtinShape === "fingerNotch" ||
              isBuiltinPocketShape(selected) ||
              isTopText(selected) ? (
                <button type="button" onClick={onRotateSelected}>
                  Rotate 90°
                </button>
              ) : null}
              <button type="button" className="danger" onClick={onDeleteSelected}>
                <svg
                  className="btn-icon"
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                >
                  <path
                    d="M3.5 4.5h9M6.5 4.5V3.25h3V4.5M5 4.5l.5 8.25h5L11 4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M7 7v4M9 7v4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                </svg>
                Delete
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
