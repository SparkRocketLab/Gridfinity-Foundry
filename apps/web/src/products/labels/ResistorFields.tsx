import {
  RESISTOR_MOUNTS,
  RESISTOR_TOLERANCES,
  RESISTOR_WATTAGES,
  defaultPackageForMount,
  defaultToleranceForMount,
  defaultWattageForPackage,
  packagesForMount,
  resistorPackageLabel,
  type ResistorDraft,
  type ResistorMount,
  type ResistorPackage,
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
  const packages = packagesForMount(draft.mount);

  const setMount = (mount: ResistorMount) => {
    if (draft.mount === mount) {
      return;
    }
    const pkg = defaultPackageForMount(mount);
    onChange({
      ...draft,
      mount,
      package: pkg,
      tolerance: defaultToleranceForMount(mount),
      wattage: defaultWattageForPackage(pkg),
    });
  };

  const setPackage = (pkg: ResistorPackage) => {
    if (draft.package === pkg) {
      return;
    }
    onChange({
      ...draft,
      package: pkg,
      wattage: defaultWattageForPackage(pkg),
    });
  };

  return (
    <>
      <span className="field-label">Mount</span>
      <div className="mode-switch" role="radiogroup" aria-label="Resistor mount">
        {RESISTOR_MOUNTS.map((mount) => (
          <button
            key={mount}
            type="button"
            role="radio"
            aria-checked={draft.mount === mount}
            className={draft.mount === mount ? "active" : undefined}
            onClick={() => setMount(mount)}
          >
            {MOUNT_LABELS[mount]}
          </button>
        ))}
      </div>
      <span className="field-label">Package</span>
      <div className="resistor-package-grid" role="listbox" aria-label="Resistor package">
        {packages.map((pkg) => {
          const selected = draft.package === pkg;
          return (
            <button
              key={pkg}
              type="button"
              role="option"
              aria-selected={selected}
              className={selected ? "is-selected" : undefined}
              onClick={() => setPackage(pkg)}
            >
              <img src={resistorImageUrl(pkg)} alt="" draggable={false} />
              <span>{resistorPackageLabel(pkg)}</span>
            </button>
          );
        })}
      </div>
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
      <p className="field-hint">Use k/M prefixes or European values like 4k7.</p>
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
