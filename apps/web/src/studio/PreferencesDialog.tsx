import {
  BUILD_PLATE_CUSTOM_ID,
  BUILD_PLATE_PRESETS,
} from "@gridfinity-studio/gridfinity";
import { LengthField } from "./DraftNumericField";
import type { StudioPreferences } from "../persist/preferences";
import type { LengthUnit } from "../units";
import { ThemeToggle } from "./ThemeToggle";

type PreferencesDialogProps = {
  open: boolean;
  preferences: StudioPreferences;
  onChange: (preferences: StudioPreferences) => void;
  onClose: () => void;
};

export function PreferencesDialog({
  open,
  preferences,
  onChange,
  onClose,
}: PreferencesDialogProps) {
  if (!open) {
    return null;
  }
  const unit: LengthUnit = preferences.lengthUnit;
  const custom = preferences.printerId === BUILD_PLATE_CUSTOM_ID;
  return (
    <div className="library-dialog-backdrop" role="presentation" onClick={onClose}>
      <div
        className="library-dialog"
        role="dialog"
        aria-labelledby="preferences-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="preferences-title">Preferences</h2>
        <label className="field color-field">
          <span>Base color</span>
          <input
            type="color"
            value={preferences.baseColor}
            aria-label="Base color"
            onChange={(event) =>
              onChange({ ...preferences, baseColor: event.target.value })
            }
          />
        </label>
        <label className="field color-field">
          <span>Insert color</span>
          <input
            type="color"
            value={preferences.insertColor}
            aria-label="Insert color"
            onChange={(event) =>
              onChange({ ...preferences, insertColor: event.target.value })
            }
          />
        </label>
        <p className="field-note">
          New designs start with these preview colors. Bambu and Prusa 3MF files
          use the colors currently selected in the design: the body in the base
          color, and cutout floors in the insert color.
        </p>
        <label className="field">
          <span>Filament</span>
          <select
            value={preferences.filament}
            onChange={(event) =>
              onChange({
                ...preferences,
                filament: event.target.value === "petg" ? "petg" : "pla",
              })
            }
          >
            <option value="pla">PLA</option>
            <option value="petg">PETG</option>
          </select>
          <span className="field-note">
            Written into Bambu and Prusa 3MF exports. The model itself does not change.
          </span>
        </label>
        <div className="field">
          <span>Units</span>
          <div className="unit-toggle" role="group" aria-label="Length units">
            <button
              type="button"
              className={unit === "mm" ? "active" : undefined}
              aria-pressed={unit === "mm"}
              onClick={() => onChange({ ...preferences, lengthUnit: "mm" })}
            >
              mm
            </button>
            <button
              type="button"
              className={unit === "in" ? "active" : undefined}
              aria-pressed={unit === "in"}
              onClick={() => onChange({ ...preferences, lengthUnit: "in" })}
            >
              in
            </button>
          </div>
          <span className="field-note">
            Default for length fields. The top bar uses the same choice.
          </span>
        </div>
        <label className="field">
          <span>Default printer</span>
          <select
            value={preferences.printerId ?? ""}
            onChange={(event) => {
              const printerId = event.target.value || null;
              const preset = BUILD_PLATE_PRESETS.find((item) => item.id === printerId);
              onChange({
                ...preferences,
                printerId,
                printerWidthMm: preset?.widthMm ?? preferences.printerWidthMm,
                printerDepthMm: preset?.depthMm ?? preferences.printerDepthMm,
              });
            }}
          >
            <option value="">Built-in bed size</option>
            {BUILD_PLATE_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
            <option value={BUILD_PLATE_CUSTOM_ID}>Custom</option>
          </select>
          <span className="field-note">
            New designs use this bed when splitting to the build plate. Saved designs keep their own size.
          </span>
        </label>
        {custom ? (
          <div className="library-dialog-pair">
            <label className="field">
              <span>Bed width</span>
              <LengthField
                unit={unit}
                minMm={50}
                maxMm={1000}
                valueMm={preferences.printerWidthMm ?? 256}
                onCommitMm={(printerWidthMm) =>
                  onChange({ ...preferences, printerWidthMm })
                }
              />
            </label>
            <label className="field">
              <span>Bed depth</span>
              <LengthField
                unit={unit}
                minMm={50}
                maxMm={1000}
                valueMm={preferences.printerDepthMm ?? 256}
                onCommitMm={(printerDepthMm) =>
                  onChange({ ...preferences, printerDepthMm })
                }
              />
            </label>
          </div>
        ) : null}
        <div className="field">
          <span>Theme</span>
          <ThemeToggle />
        </div>
        <div className="library-dialog-actions">
          <button type="button" className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
