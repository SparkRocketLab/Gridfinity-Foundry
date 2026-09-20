import {
  RESISTOR_MOUNTS,
  RESISTOR_TOLERANCES,
  RESISTOR_WATTAGES,
  applyResistorPackage,
  isResistorPackage,
  packagesForMount,
  resistorPackageLabel,
  type ResistorDraft,
  type ResistorMount,
} from "@gridfinity-studio/labels";
import { resistorImageUrl } from "./HardwareIcons";

type ResistorFieldsProps = {
  draft: ResistorDraft;
  onChange: (next: ResistorDraft, record?: boolean) => void;
};

const MOUNT_LABELS: Record<ResistorMount, string> = {
  through_hole: "Through-hole",
  smd: "SMD",
};

export function ResistorFields({ draft, onChange }: ResistorFieldsProps) {
  const setPackage = (raw: string) => {
    if (!isResistorPackage(raw) || raw === draft.package) {
      return;
    }
    onChange({ ...draft, ...applyResistorPackage(draft, raw) });
  };

  return (
    <>
      <label className="field">
        <span>Package</span>
        <span className="field-shell resistor-package-shell">
          <img
            className="resistor-package-preview"
            src={resistorImageUrl(draft.package)}
            alt=""
            draggable={false}
          />
          <select
            value={draft.package}
            onChange={(event) => setPackage(event.target.value)}
          >
            {RESISTOR_MOUNTS.map((mount) => (
              <optgroup key={mount} label={MOUNT_LABELS[mount]}>
                {packagesForMount(mount).map((pkg) => (
                  <option key={pkg} value={pkg}>
                    {resistorPackageLabel(pkg)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </span>
      </label>
      <label className="field">
        <span>Resistance</span>
        <input
          value={draft.resistance}
          autoComplete="off"
          placeholder="10k, 4.7k, 4k7, 100R"
          onChange={(event) =>
            onChange({ ...draft, resistance: event.target.value }, false)
          }
        />
      </label>
      <p className="field-callout" role="note">
        Use k/M prefixes or European values like 4k7.
      </p>
      <label className="field">
        <span>Tolerance</span>
        <span className="field-shell">
          <select
            value={draft.tolerance}
            onChange={(event) =>
              onChange({ ...draft, tolerance: event.target.value })
            }
          >
            <option value="">None</option>
            {RESISTOR_TOLERANCES.map((tolerance) => (
              <option key={tolerance} value={tolerance}>
                ±{tolerance}
              </option>
            ))}
          </select>
        </span>
      </label>
      <label className="field">
        <span>Wattage</span>
        <span className="field-shell">
          <select
            value={draft.wattage}
            onChange={(event) =>
              onChange({ ...draft, wattage: event.target.value })
            }
          >
            <option value="">None</option>
            {RESISTOR_WATTAGES.map((wattage) => (
              <option key={wattage} value={wattage}>
                {wattage}
              </option>
            ))}
          </select>
        </span>
      </label>
      <label className="field">
        <span>Note</span>
        <input
          value={draft.note}
          autoComplete="off"
          placeholder="Metal film, 50 ppm..."
          onChange={(event) =>
            onChange({ ...draft, note: event.target.value }, false)
          }
        />
      </label>
    </>
  );
}
