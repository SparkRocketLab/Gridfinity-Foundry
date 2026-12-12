import type { LipDesign } from "@gridfinity-studio/document";
import { LIP_DESIGNS } from "@gridfinity-studio/document";
import {
  BUILD_PLATE_CUSTOM_ID,
  BUILD_PLATE_PRESETS,
  matchBuildPlatePreset,
} from "@gridfinity-studio/gridfinity";
import { LengthField } from "./DraftNumericField";
import type { LengthUnit } from "../units";

type FieldToggleProps = {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
};

export function FieldToggle({
  checked,
  label,
  disabled,
  onChange,
}: FieldToggleProps) {
  return (
    <label className={`field toggle${disabled ? " is-disabled" : ""}`}>
      <span className="toggle-control">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="toggle-track" aria-hidden="true" />
      </span>
      <span>{label}</span>
    </label>
  );
}

type LipDesignRadiosProps = {
  value: LipDesign;
  onChange: (design: LipDesign) => void;
};

export function LipDesignRadios({ value, onChange }: LipDesignRadiosProps) {
  return (
    <>
      <span className="field-label">Lip Design</span>
      <div className="mode-switch" role="radiogroup" aria-label="Lip Design">
        {LIP_DESIGNS.map((design) => (
          <button
            key={design}
            type="button"
            role="radio"
            aria-checked={value === design}
            className={value === design ? "active" : undefined}
            onClick={() => onChange(design)}
          >
            {design === "default" ? "Default" : "None"}
          </button>
        ))}
      </div>
    </>
  );
}

type SplitBuildPlateFieldsProps = {
  enabled: boolean;
  widthMm: number;
  depthMm: number;
  lengthUnit: LengthUnit;
  onEnabledChange: (enabled: boolean) => void;
  onSizeChange: (widthMm: number, depthMm: number) => void;
  minMm?: number;
  maxMm?: number;
};

export function SplitBuildPlateFields({
  enabled,
  widthMm,
  depthMm,
  lengthUnit,
  onEnabledChange,
  onSizeChange,
  minMm = 40,
  maxMm = 600,
}: SplitBuildPlateFieldsProps) {
  return (
    <>
      <FieldToggle
        checked={enabled}
        label="Split to build plate"
        onChange={onEnabledChange}
      />
      {enabled ? (
        <>
          <label className="field">
            <span>Printer</span>
            <span className="field-shell">
              <select
                value={matchBuildPlatePreset(widthMm, depthMm)}
                onChange={(e) => {
                  const id = e.target.value;
                  const preset = BUILD_PLATE_PRESETS.find(
                    (item) => item.id === id,
                  );
                  if (preset) {
                    onSizeChange(preset.widthMm, preset.depthMm);
                  }
                }}
              >
                {BUILD_PLATE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
                <option value={BUILD_PLATE_CUSTOM_ID}>Custom</option>
              </select>
            </span>
          </label>
          <label className="field">
            <span>Width</span>
            <LengthField
              valueMm={widthMm}
              minMm={minMm}
              maxMm={maxMm}
              stepMm={1}
              unit={lengthUnit}
              onCommitMm={(next) => onSizeChange(next, depthMm)}
            />
          </label>
          <label className="field">
            <span>Depth</span>
            <LengthField
              valueMm={depthMm}
              minMm={minMm}
              maxMm={maxMm}
              stepMm={1}
              unit={lengthUnit}
              onCommitMm={(next) => onSizeChange(widthMm, next)}
            />
          </label>
        </>
      ) : null}
    </>
  );
}
