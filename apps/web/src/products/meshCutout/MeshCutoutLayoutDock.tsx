import type { Command } from "@gridfinity-studio/app-core";
import {
  configureBinShellCommand,
  prepareMeshCutoutLayoutCommand,
  setInsertLipDesignCommand,
  setInsertPocketOffsetCommand,
  setMeshClearanceCommand,
  setMeshCutoutModeCommand,
  setToolTransformCommand,
} from "@gridfinity-studio/app-core";
import type { Feature, MeshCutoutMode, Tool } from "@gridfinity-studio/document";
import {
  TRACE_OFFSET_LEVELS,
  normalizeMeshCutoutMode,
  normalizeMeshLayoutFace,
  traceOffsetLevelFromMm,
  traceOffsetMm,
  type TraceOffsetLevel,
} from "@gridfinity-studio/gridfinity";
import { FieldToggle, LipDesignRadios } from "../../studio/DockControls";
import { LengthField } from "../../studio/DraftNumericField";
import { formatLength, type LengthUnit } from "../../units";

type BinShell = Extract<Feature, { kind: "binShell" }>;

const FACE_LABEL = {
  front: "Front",
  back: "Back",
  left: "Left",
  right: "Right",
  top: "Top",
  bottom: "Bottom",
} as const;

export type MeshCutoutLayoutDockProps = {
  bin: BinShell;
  tools: Tool[];
  lengthUnit: LengthUnit;
  clearanceMm: number;
  pocketOffset: number;
  insertHeight: { stackMm: number; heightUnits: number };
  selectedToolId: string | null;
  dispatch: (
    command: Command,
    options?: { coalesce?: boolean },
  ) => unknown;
  onSelectTool: (toolId: string) => void;
  onReplaceModel: () => void;
  onReorient: () => void;
};

export function MeshCutoutLayoutDock({
  bin,
  tools,
  lengthUnit,
  clearanceMm,
  pocketOffset,
  insertHeight,
  selectedToolId,
  dispatch,
  onSelectTool,
  onReplaceModel,
  onReorient,
}: MeshCutoutLayoutDockProps) {
  const level = traceOffsetLevelFromMm(clearanceMm);
  const mesh = tools.find((t) => t.meshBoundsMm);
  const bounds = mesh?.meshBoundsMm;
  const face = normalizeMeshLayoutFace(mesh?.meshLayoutFace);
  const cutoutMode = normalizeMeshCutoutMode(mesh?.meshCutoutMode);

  return (
    <section>
      <h2>Layout</h2>
      <p className="hint">
        Position the model on the bin. Clearance expands the cavity.
        {cutoutMode === "3d"
          ? " Half the model height is buried for the 3D mesh cut."
          : " The 2D outline is extruded to a flat pocket floor."}
      </p>

      <span className="field-label">Model</span>
      {mesh ? (
        <button
          type="button"
          className={
            selectedToolId === mesh.id ? "tool-chip is-selected" : "tool-chip"
          }
          onClick={() => onSelectTool(mesh.id)}
        >
          {mesh.name}
        </button>
      ) : (
        <p className="hint">No model loaded.</p>
      )}
      {bounds ? (
        <p className="hint">
          {formatLength(bounds.sizeX, lengthUnit)} ×{" "}
          {formatLength(bounds.sizeY, lengthUnit)} ×{" "}
          {formatLength(bounds.sizeZ, lengthUnit)}
          {" · "}
          {FACE_LABEL[face]} down
          {" · "}
          {cutoutMode === "3d" ? "3D mesh" : "2D outline"}
        </p>
      ) : null}

      <span className="field-label">Cutout style</span>
      <div
        className="mode-switch"
        role="radiogroup"
        aria-label="Cutout style"
      >
        {(["3d", "2d"] as MeshCutoutMode[]).map((mode) => (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={cutoutMode === mode}
            className={cutoutMode === mode ? "active" : undefined}
            onClick={() => dispatch(setMeshCutoutModeCommand(mode))}
          >
            {mode === "3d" ? "3D mesh" : "2D outline"}
          </button>
        ))}
      </div>
      <div className="field-row">
        <button type="button" onClick={onReplaceModel}>
          Replace model
        </button>
        <button type="button" onClick={onReorient}>
          Change face
        </button>
        {mesh ? (
          <button
            type="button"
            onClick={() => {
              const transform = {
                ...mesh.transform,
                rotationDeg: (mesh.transform.rotationDeg + 90) % 360,
              };
              dispatch(setToolTransformCommand(mesh.id, transform));
              dispatch(prepareMeshCutoutLayoutCommand({ clearanceMm }));
            }}
          >
            Rotate 90°
          </button>
        ) : null}
        <button
          type="button"
          onClick={() =>
            dispatch(prepareMeshCutoutLayoutCommand({ clearanceMm }))
          }
        >
          Auto-place
        </button>
      </div>

      <span className="field-label">Clearance</span>
      <div
        className="mode-switch trace-offset"
        role="radiogroup"
        aria-label="Clearance"
      >
        {TRACE_OFFSET_LEVELS.map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={level === value}
            className={level === value ? "active" : undefined}
            onClick={() => {
              const next = traceOffsetMm(value as TraceOffsetLevel);
              dispatch(setMeshClearanceCommand(next), { coalesce: true });
              dispatch(prepareMeshCutoutLayoutCommand({ clearanceMm: next }));
            }}
          >
            {value === "none"
              ? "None"
              : value === "small"
                ? "Small"
                : value === "medium"
                  ? "Medium"
                  : "Large"}
          </button>
        ))}
      </div>
      <p className="hint">
        Offset {formatLength(clearanceMm, lengthUnit)} on all sides
      </p>

      <label className="field">
        <span className="field-label">Pocket offset</span>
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
        {" · "}
        {bin.unitsX}×{bin.unitsY}
      </p>

      <LipDesignRadios
        value={bin.lipDesign ?? "default"}
        onChange={(design) => dispatch(setInsertLipDesignCommand(design))}
      />
      <FieldToggle
        checked={bin.magnets === true}
        label="Magnet holes"
        onChange={(checked) =>
          dispatch(
            configureBinShellCommand({
              id: bin.id,
              magnets: checked,
            }),
          )
        }
      />
    </section>
  );
}
