import type {
  ResistorDraft,
  ResistorMount,
  ResistorPackage,
} from "./types.js";
import { RESISTOR_PACKAGES } from "./types.js";

const PACKAGE_SET = new Set<string>(RESISTOR_PACKAGES);

const DEFAULT_WATTAGE_BY_PACKAGE: Record<ResistorPackage, string> = {
  axial: "1/4W",
  "0201": "1/20W",
  "0402": "1/16W",
  "0603": "1/10W",
  "0805": "1/8W",
  "1206": "1/4W",
  "1210": "1/2W",
  "2010": "3/4W",
  "2512": "1W",
};

export function isResistorPackage(value: string): value is ResistorPackage {
  return PACKAGE_SET.has(value);
}

export function resistorPackageMount(pkg: ResistorPackage): ResistorMount {
  return pkg === "axial" ? "through_hole" : "smd";
}

export function resistorPackageLabel(pkg: ResistorPackage): string {
  return pkg === "axial" ? "Axial" : pkg;
}

export function packagesForMount(mount: ResistorMount): ResistorPackage[] {
  return RESISTOR_PACKAGES.filter((pkg) => resistorPackageMount(pkg) === mount);
}

export function defaultPackageForMount(mount: ResistorMount): ResistorPackage {
  return mount === "through_hole" ? "axial" : "0603";
}

export function defaultWattageForPackage(pkg: ResistorPackage): string {
  return DEFAULT_WATTAGE_BY_PACKAGE[pkg];
}

export function defaultToleranceForMount(mount: ResistorMount): string {
  return mount === "through_hole" ? "5%" : "1%";
}

export function applyResistorPackage(
  current: Pick<ResistorDraft, "mount" | "package" | "tolerance" | "wattage">,
  pkg: ResistorPackage,
): Pick<ResistorDraft, "mount" | "package" | "tolerance" | "wattage"> {
  const mount = resistorPackageMount(pkg);
  return {
    mount,
    package: pkg,
    wattage: defaultWattageForPackage(pkg),
    tolerance:
      mount === current.mount
        ? current.tolerance
        : defaultToleranceForMount(mount),
  };
}

export function defaultResistorFields(
  mount: ResistorMount = "smd",
): Pick<
  ResistorDraft,
  "mount" | "package" | "resistance" | "tolerance" | "wattage"
> {
  const pkg = defaultPackageForMount(mount);
  return {
    mount,
    package: pkg,
    resistance: "",
    tolerance: defaultToleranceForMount(mount),
    wattage: defaultWattageForPackage(pkg),
  };
}

function prefixMultiplier(prefix: string | undefined): number | null {
  if (!prefix) {
    return 1;
  }
  if (prefix === "M") {
    return 1e6;
  }
  if (prefix === "G") {
    return 1e9;
  }
  const lower = prefix.toLowerCase();
  if (lower === "k") {
    return 1e3;
  }
  if (prefix === "m") {
    return 1e-3;
  }
  if (lower === "r") {
    return 1;
  }
  if (lower === "g") {
    return 1e9;
  }
  return null;
}

function trimNumber(value: number): string {
  if (!Number.isFinite(value)) {
    return "";
  }
  return String(Number.parseFloat(value.toPrecision(6)));
}

/** Parse a workshop resistance string into ohms, or null if invalid. */
export function parseResistanceOhms(raw: string): number | null {
  const text = raw
    .trim()
    .replace(/Ω/g, "")
    .replace(/\s+/g, "")
    .replace(/ohms?/i, "");
  if (!text) {
    return null;
  }

  const euro = text.match(/^(\d*)([rRkKmMG])(\d+)$/);
  if (euro) {
    const multiplier = prefixMultiplier(euro[2]);
    if (multiplier == null) {
      return null;
    }
    const whole = euro[1] || "0";
    const value = Number(`${whole}.${euro[3]}`);
    if (!Number.isFinite(value) || value <= 0) {
      return null;
    }
    return value * multiplier;
  }

  const standard = text.match(/^(\d+(?:\.\d+)?)([rRkKmMG])?$/);
  if (!standard) {
    return null;
  }
  const multiplier = prefixMultiplier(standard[2]);
  if (multiplier == null) {
    return null;
  }
  const value = Number(standard[1]);
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }
  return value * multiplier;
}

export function formatOhms(ohms: number): string {
  if (!Number.isFinite(ohms) || ohms <= 0) {
    return "";
  }
  if (ohms >= 1e6) {
    return `${trimNumber(ohms / 1e6)} MΩ`;
  }
  if (ohms >= 1e3) {
    return `${trimNumber(ohms / 1e3)} kΩ`;
  }
  if (ohms >= 1) {
    return `${trimNumber(ohms)} Ω`;
  }
  return `${trimNumber(ohms * 1e3)} mΩ`;
}

export function formatResistance(raw: string): string {
  const ohms = parseResistanceOhms(raw);
  if (ohms == null) {
    return "";
  }
  return formatOhms(ohms);
}

export function formatTolerance(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "";
  }
  const cleaned = trimmed.replace(/^±\s*/, "").replace(/\s+/g, "");
  const percent = /%$/.test(cleaned) ? cleaned : `${cleaned}%`;
  return `±${percent}`;
}

export function formatResistorSubtitle(input: {
  package: ResistorPackage | "";
  wattage: string;
  tolerance: string;
}): string {
  const parts: string[] = [];
  if (input.package && input.package !== "axial") {
    parts.push(resistorPackageLabel(input.package));
  }
  const wattage = input.wattage.trim();
  if (wattage) {
    parts.push(wattage);
  }
  const tolerance = formatTolerance(input.tolerance);
  if (tolerance) {
    parts.push(tolerance);
  }
  return parts.join(" · ");
}
